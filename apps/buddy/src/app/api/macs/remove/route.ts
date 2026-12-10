import { getMacHandlers } from "#src/server/macs/get-mac-handlers.ts";

export function POST(request: Request) {
  return getMacHandlers().remove(request);
}
