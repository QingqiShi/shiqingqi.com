import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import sharp from "sharp";
import { afterEach, expect, it } from "vitest";
import type { AttachedFile } from "#src/assistant/agent/files/attached-files.ts";
import { LONG_PASTE_CHARS } from "#src/assistant/check-attachments.ts";
import { assistantSession } from "./assistant-session.ts";

const sessions: { close: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((session) => session.close()));
});

async function session() {
  const chat = await assistantSession();
  sessions.push(chat);
  return chat;
}

function succeeded(calls: readonly { name: string; output: unknown }[]) {
  return calls
    .filter(({ output }) => !JSON.stringify(output ?? null).includes("error"))
    .map(({ name }) => name);
}

const PORTO_DAY = `帮我把下面这段 4 月 19 日（波尔图那天）的行程加进去，每一段怎么走也要留着，原来那天已有的安排不用动。

09:00 从酒店出发，步行 8 分钟到圣本笃火车站（São Bento），看大厅里的蓝白瓷砖画，大概停 30 分钟。早上人少，拍照不用排队。
09:45 在圣本笃站坐地铁 D 线（黄线），往 Santo Ovídio 方向坐 2 站，到 Jardim do Morro 站下车，出站步行 3 分钟就是山顶花园，可以看路易一世大桥和老城全景。停 40 分钟。
10:40 从花园旁边坐加亚缆车（Teleférico de Gaia）下到河边，单程 7 欧，约 5 分钟。下来就是加亚酒窖区。
11:00 参观 Cálem 酒窖，已订 11:00 的中文导览，订单号 CAL-88213，含两杯波特酒试饮，全程约 1 小时。要提前 10 分钟到前台换票。
12:30 沿河步行 12 分钟，走路易一世大桥下层回到里贝拉（Ribeira）一侧，在河边的 Taberna dos Mercadores 吃午饭，位子订在 12:45，两个人，店很小不能迟到超过 10 分钟。
14:30 从里贝拉的 Infante 站坐 1 路老式有轨电车沿河往西，坐到终点 Passeio Alegre，车程约 25 分钟，车票上车买，每人 6 欧，只收现金。
15:10 从 Passeio Alegre 步行 10 分钟到 Felgueiras 灯塔，沿海边散步到 Foz 的 Praia dos Ingleses，停 1 小时左右，风大记得带外套。
16:30 在 Praia dos Ingleses 对面坐 500 路巴士回市区，大约 30 分钟，在 Praça da Liberdade 站下车。500 路是双层巴士，尽量坐上层右侧，可以一路看河。
17:15 步行 6 分钟到莱罗书店（Livraria Lello），门票已在网上买好 17:30 的时段，凭二维码入场，票价可抵扣买书。
18:30 步行 4 分钟到教士塔（Torre dos Clérigos），登塔看日落，225 级台阶，没有电梯，最后入场 18:45。
20:00 晚饭在 Cantinho do Avillez，订了 20:00 两位，订位名字是 Alex，离教士塔步行 9 分钟。
22:00 步行 15 分钟回酒店，或者在 Aliados 站坐地铁 D 线 1 站到 São Bento。

其他提醒：地铁票用 Andante 卡，Z2 区单程 1.40 欧，卡本身 0.60 欧可以反复充值；D 线和缆车不是一个系统，缆车要另外买票；1 路电车和 500 路巴士都不能刷 Andante 卡里的地铁次数，要单独付钱；酒窖导览结束后前台可以寄存买的酒，当天 18:00 前取；周一莱罗书店人最少，但我们这天不是周一，所以一定要按时段进；晚饭那家如果迟到 15 分钟会取消订位，路上不要逛太久。还有，Felgueiras 灯塔那一段如果下雨就改成去 Serralves 当代艺术博物馆，从 Passeio Alegre 坐 207 路巴士 15 分钟到 Serralves 站，门票 20 欧，开到 19:00。午饭那家的招牌是海鲜饭和烤章鱼，两个人点一份海鲜饭加一个前菜就够了，结账只收现金或葡萄牙本地卡，旁边 50 米有取款机。回程如果累了，也可以从 Praia dos Ingleses 直接打车回酒店，大约 12 欧、20 分钟，但傍晚河边那条路容易堵。整天下来步行大概 9 公里，鞋要穿舒服的；老城石板路多、坡也多，带小孩或推车的话，里贝拉到圣本笃那一段建议改坐 Funicular dos Guindais 缆车上去，单程 4 欧，每 10 分钟一班。

再补几条朋友去年走同一条线的经验：圣本笃站大厅 9 点前几乎没人，9 点半以后旅行团就到了；Jardim do Morro 的草坪下午会有街头艺人，但上午光线拍大桥更好；加亚缆车排队一般不超过 10 分钟，恐高的话可以改成走大桥上层过去，再从 Calçada da Serra 那条坡路走下去，大约 15 分钟，路比较陡；Cálem 的导览每个时段只有 25 个名额，迟到就只能等下一场英文的；1 路电车座位很少，想坐着就提前 10 分钟到 Infante 站排队，站在右侧窗边能看到河口；Foz 海边的咖啡馆 Praia da Luz 可以歇脚，但不用提前订；500 路回程在 Castelo do Queijo 之后人会很多，从 Praia dos Ingleses 上车正好有座；莱罗书店里面楼梯很窄，背大包会被要求寄存，寄存柜在入口左手边，免费；教士塔顶上平台很小，日落前半小时最挤，想拍照就早 20 分钟上去；Cantinho do Avillez 的套餐不用点，单点两个主菜加一个甜品刚好；回酒店那段夜里很安全，但石板路下雨后很滑。`;

it("the assistant gets a long pasted itinerary and saves a change from it", async () => {
  expect(PORTO_DAY.length).toBeGreaterThan(LONG_PASTE_CHARS);
  const chat = await session();

  const turn = await chat.send(PORTO_DAY);

  expect(turn.status).toBe("ok");
  expect(succeeded(turn.toolCalls)).toContain("change_trip");
  // Only the paste names this restaurant.
  expect(JSON.stringify(await chat.readTrip())).toContain(
    "Cantinho do Avillez",
  );
});

it("the assistant reads the rest of a text that is too long for the message", async () => {
  const day = (n: number) =>
    `第 ${String(n)} 篇游记：早上在住处附近的咖啡馆吃了蛋挞和咖啡，然后沿着河边散步，中午随便找了一家小馆子，下午去了一个观景台，傍晚回住处休息。这一天没有什么特别要记的，天气不错，人也不多。`;
  const notes = `${Array.from({ length: 220 }, (_, index) => day(index + 1)).join("\n")}\n最后补充最重要的一条：波尔图那晚的晚饭订在 Adega São Nicolau，时间是 19:45，订位编号 SN-60417。`;
  expect(notes.length).toBeGreaterThan(20_000);
  const chat = await session();

  const turn = await chat.send(
    "这是朋友发来的长游记，帮我看看里面晚饭订的是哪家、几点、订位编号多少？",
    [
      {
        name: "粘贴的文字",
        kind: "text",
        mediaType: "text/plain",
        data: new TextEncoder().encode(notes),
      },
    ],
  );

  expect(turn.status).toBe("ok");
  expect(succeeded(turn.toolCalls)).toContain("read_file");
  expect(turn.text).toContain("SN-60417");
});

async function bookings(pages: number): Promise<AttachedFile> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let page = 1; page <= pages; page += 1) {
    const sheet = document.addPage([595, 842]);
    sheet.drawText(
      page === pages - 1
        ? "Douro boat tour, 19 April 2027, 14:30. Booking code ZX-4471."
        : `Page ${String(page)}: general terms and conditions.`,
      { x: 50, y: 760, size: 16, font },
    );
  }
  return {
    name: "bookings.pdf",
    kind: "pdf",
    mediaType: "application/pdf",
    data: await document.save(),
  };
}

it("the assistant reads the pages of a PDF that is too long for the message", async () => {
  const chat = await session();

  const turn = await chat.send(
    "What is the booking code of the Douro boat tour in this PDF?",
    [await bookings(14)],
  );

  expect(turn.status).toBe("ok");
  expect(succeeded(turn.toolCalls)).toContain("read_file");
  expect(turn.text).toContain("ZX-4471");

  // The pages that it read are stored, and the next turn sends them again.
  const next = await chat.send("And what time does that boat tour start?");
  expect(next.status).toBe("ok");
  expect(next.text).toMatch(/14[:.]30|2[:.]30/);
});

it("the assistant takes a message that is only a long PDF, with no words", async () => {
  const chat = await session();

  const first = await chat.send("", [await bookings(14)]);
  expect(first.status).toBe("ok");

  const next = await chat.send("What is the booking code of the boat tour?");
  expect(next.status).toBe("ok");
  expect(next.text).toContain("ZX-4471");
});

it("the assistant can send the reading sub-agent to a long PDF", async () => {
  const chat = await session();

  const turn = await chat.send(
    "Send reading_agent to this PDF to find the booking code of the Douro boat tour, and tell me the code.",
    [await bookings(45)],
  );

  expect(turn.status).toBe("ok");
  expect(succeeded(turn.toolCalls)).toContain("reading_agent");
  expect(turn.text).toContain("ZX-4471");
});

it("the assistant reads small text in a long screenshot by looking at a part of it", async () => {
  const lines = Array.from({ length: 300 }, (_, index) =>
    index === 237
      ? "Door code for the flat in Porto: 7731#"
      : `Message ${String(index + 1)}: see you soon, have a good trip.`,
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1170" height="9000"><rect width="100%" height="100%" fill="white"/>${lines
    .map(
      (line, index) =>
        `<text x="40" y="${String(40 + index * 29.5)}" font-family="Helvetica, Arial, sans-serif" font-size="13" fill="black">${line}</text>`,
    )
    .join("")}</svg>`;
  const chat = await session();

  const turn = await chat.send(
    "What is the door code in this screenshot of my chat?",
    [
      {
        name: "chat.png",
        kind: "image",
        mediaType: "image/png",
        data: new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer()),
      },
    ],
  );

  expect(turn.status).toBe("ok");
  expect(succeeded(turn.toolCalls)).toContain("read_file");
  expect(turn.text).toContain("7731");

  const next = await chat.send(
    "Which message number is right above the door code?",
  );
  expect(next.status).toBe("ok");
  expect(next.text).toContain("237");
});
