import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Text } from "@tuja/ui/components/text";
import type { Metadata } from "next";
import { publicPageMetadata } from "#src/landing/public-page-metadata.ts";
import { LegalPage, LegalSection } from "#src/legal/legal-page.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const locale = validateLocale((await props.params).locale);
  return {
    title: t({ en: "Terms and privacy", zh: "服务条款和隐私政策" }),
    description: t({
      en: "The terms of Trips, what it keeps about you, and who else gets it.",
      zh: "旅行计划的服务条款、它保存你的哪些信息，以及还有谁会拿到这些信息。",
    }),
    ...publicPageMetadata("/terms", locale),
  };
}

export default function Page() {
  return (
    <LegalPage
      title={t({ en: "Terms and privacy", zh: "服务条款和隐私政策" })}
      updated={t({
        en: "Last changed on 31 December 2026.",
        zh: "最后更新于 2026 年 12 月 31 日。",
      })}
    >
      <LegalSection title={t({ en: "Terms", zh: "服务条款" })}>
        <Text as="p">
          {t({
            en: "Trips is a personal project, run by the owner of qingqi.dev. It costs nothing, and it can change or stop.",
            zh: "旅行计划是一个个人项目，由 qingqi.dev 的主人运营。它不收费，也可能改变或停止。",
          })}
        </Text>
        <Text as="p">
          {t({
            en: "A trip shows only to its members, and its owners add people with invite links. Put in a trip only what you are happy for its members to read.",
            zh: "行程只对它的成员可见，所有者通过邀请链接把人加进来。只在行程里写你愿意让成员看到的内容。",
          })}
        </Text>
        <Text as="p">
          {t({
            en: "A plan is a guide. Check times and prices with the places themselves.",
            zh: "行程仅供参考。时间和价格请以各地官方信息为准。",
          })}
        </Text>
      </LegalSection>
      <LegalSection title={t({ en: "Privacy", zh: "隐私政策" })}>
        <Text as="p">
          {t({
            en: "Trips keeps your email address, the public key of each passkey, and a record of each device that you sign in on, with the name that its browser gives. The owners of a trip that you join see your email address.",
            zh: "旅行计划保存你的邮箱地址、每个通行密钥的公钥，以及你登录的每台设备的记录和该设备浏览器报出的名称。你加入的行程的所有者能看到你的邮箱地址。",
          })}
        </Text>
        <Text as="p">
          {t({
            en: "Vercel hosts the site and counts the pages that are opened. Neon holds the database. Resend sends the emails with your codes. Upstash counts requests by IP address and by a hash of your email address, to limit them. Maps come from Google Maps, and the weather from Open-Meteo. When you ask the trip assistant something or ask for a change, Anthropic gets the trip, what you type or paste and the files that you attach, to answer.",
            zh: "Vercel 托管网站并统计被打开的页面。Neon 存放数据库。Resend 发送带验证码的邮件。Upstash 按 IP 地址和邮箱地址的哈希值统计请求次数，以限制请求频率。地图来自 Google 地图，天气来自 Open-Meteo。当你向行程助手提问或请求修改时，Anthropic 会收到行程、你输入或粘贴的内容以及你附上的文件，用来回答。",
          })}
        </Text>
        <Text as="p">
          {t({
            en: "What you type or paste to the trip assistant and the files that you attach are kept with your account, in the conversation that they belong to, and only you can read them. What it remembers about a trip is shared with the trip's members.",
            zh: "你对行程助手输入或粘贴的内容以及你附上的文件，会随所在的对话保存在你的账号下，只有你能看到。它为某个行程记住的内容由该行程的成员共享。",
          })}
        </Text>
        <Text as="p">
          {t({
            en: "Cookies keep you signed in and remember your language and layout.",
            zh: "Cookie 用于保持登录，并记住你的语言和布局。",
          })}
        </Text>
        <Text as="p">
          {t({
            en: "When you delete a trip, a note or your account, nobody can open it any more, but this site keeps it, so that you can bring it back. The same is true of your email address. To get a deleted account back, enter the same email on the sign-in page.",
            zh: "你删除行程、记忆或账号后，谁都不能再打开它们，但本站会保留这些内容，方便你找回。你的邮箱地址也会保留。想找回已删除的账号，在登录页输入同一个邮箱就行。",
          })}
        </Text>
      </LegalSection>
    </LegalPage>
  );
}
