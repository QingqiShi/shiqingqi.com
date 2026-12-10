import { once } from "node:events";
import { createWriteStream, type WriteStream } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { finished } from "node:stream/promises";
import { Unzip, UnzipInflate } from "fflate";
import { isFileName } from "./research-file.ts";

const CHUNK_BYTES = 1 << 16;

export interface UnzippedFile {
  name: string;
  /** In bytes. */
  size: number;
}

interface Output {
  name: string;
  stream: WriteStream;
  size: number;
  done: Promise<void>;
}

/**
 * Unzips the file at `zip` into `folder`, skipping the files that `skip`
 * names. Each file's bytes are written exactly as they are in the zip. It
 * reads the zip from disk in one pass and writes the output of each chunk
 * before it reads the next, so that memory use does not grow with the size
 * of a file. Refuses a file name that is not a plain name of safe
 * characters, and a file that already exists in the folder. Returns the
 * files in the zip's order.
 */
export async function unzipFiles(
  zip: string,
  folder: string,
  { skip }: { skip: (name: string) => boolean },
): Promise<UnzippedFile[]> {
  const outputs: Output[] = [];
  const failures: unknown[] = [];
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  unzip.onfile = (file) => {
    if (skip(file.name)) return;
    if (!isFileName(file.name)) {
      failures.push(
        new Error(
          `The zip file holds ${JSON.stringify(file.name)}, which is not a plain file name.`,
        ),
      );
      return;
    }
    const stream = createWriteStream(join(folder, file.name), { flags: "wx" });
    const output: Output = {
      name: file.name,
      stream,
      size: 0,
      done: finished(stream).catch((error: unknown) => {
        failures.push(error);
      }),
    };
    outputs.push(output);
    file.ondata = (error, chunk, final) => {
      if (error) {
        failures.push(error);
        return;
      }
      output.size += chunk.length;
      stream.write(chunk);
      if (final) stream.end();
    };
    file.start();
  };
  const handle = await open(zip, "r");
  try {
    const buffer = new Uint8Array(CHUNK_BYTES);
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, CHUNK_BYTES, null);
      if (bytesRead === 0) break;
      unzip.push(buffer.slice(0, bytesRead));
      if (failures.length > 0) throw failures[0];
      await Promise.all(
        outputs
          .filter((output) => output.stream.writableNeedDrain)
          .map((output) =>
            Promise.race([once(output.stream, "drain"), output.done]),
          ),
      );
    }
    unzip.push(new Uint8Array(0), true);
    const cut = outputs.filter((output) => !output.stream.writableEnded);
    for (const output of cut) output.stream.end();
    await Promise.all(outputs.map((output) => output.done));
    if (failures.length > 0) throw failures[0];
    if (cut.length > 0) {
      throw new Error(
        `The zip file ends inside ${cut.map((output) => output.name).join(", ")}.`,
      );
    }
    return outputs.map(({ name, size }) => ({ name, size }));
  } catch (error) {
    for (const output of outputs) output.stream.destroy();
    throw error;
  } finally {
    await handle.close();
  }
}
