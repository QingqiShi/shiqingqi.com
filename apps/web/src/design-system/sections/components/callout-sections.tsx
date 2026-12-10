import { MegaphoneIcon } from "@phosphor-icons/react/dist/ssr/Megaphone";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Callout } from "@tuja/ui/components/callout";
import { PropsTable } from "#src/design-system/props-table.tsx";
import { SectionIntro } from "#src/design-system/section-intro.tsx";
import { SpecimenSection } from "#src/design-system/specimen-section.tsx";
import { Specimen, SpecimenGrid } from "#src/design-system/specimen.tsx";
import { CalloutDismissSpecimen } from "./callout-specimens.tsx";

export function CalloutSections() {
  return (
    <>
      <SpecimenSection label={t({ en: "Intents", zh: "意图色" })}>
        <SpecimenGrid css={styles.calloutGrid}>
          <Specimen caption="info">
            <Callout intent="info" title={t({ en: "Heads up", zh: "请注意" })}>
              {t({
                en: "Your export keeps running in the background. We'll email you when it's ready.",
                zh: "导出将在后台继续运行——完成后我们会通过邮件通知你。",
              })}
            </Callout>
          </Specimen>
          <Specimen caption="success">
            <Callout
              intent="success"
              title={t({ en: "Changes saved", zh: "更改已保存" })}
            >
              {t({
                en: "Your profile is live and visible to everyone.",
                zh: "你的资料已发布，所有人均可查看。",
              })}
            </Callout>
          </Specimen>
          <Specimen caption="warning">
            <Callout
              intent="warning"
              title={t({ en: "Storage almost full", zh: "存储空间即将用满" })}
            >
              {t({
                en: "You're using 92% of your plan's space.",
                zh: "你已使用套餐 92% 的空间。",
              })}
            </Callout>
          </Specimen>
          <Specimen caption="destructive">
            <Callout
              intent="destructive"
              title={t({ en: "Payment failed", zh: "付款失败" })}
            >
              {t({
                en: "We couldn't charge the card ending in 4242. Update it to keep your subscription.",
                zh: "无法向尾号 4242 的卡扣款。请更新卡片以保留订阅。",
              })}
            </Callout>
          </Specimen>
          <Specimen caption="primary">
            <Callout
              intent="primary"
              title={t({ en: "New in 2.0", zh: "2.0 新功能" })}
            >
              {t({
                en: "Segmented button groups now support leading icons.",
                zh: "分段按钮组现已支持前置图标。",
              })}
            </Callout>
          </Specimen>
          <Specimen caption="neutral">
            <Callout
              intent="neutral"
              title={t({ en: "Read-only workspace", zh: "只读工作区" })}
            >
              {t({
                en: "You have view access. Ask an owner for edit rights.",
                zh: "你拥有查看权限。如需编辑，请向所有者申请。",
              })}
            </Callout>
          </Specimen>
        </SpecimenGrid>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Body only", zh: "仅正文" })}>
        <Specimen caption={t({ en: "no title", zh: "无标题" })}>
          <Callout intent="info">
            {t({
              en: "Omit the title for a single short line. The icon and tint still carry the Intent.",
              zh: "省略标题即为单行简讯——图标与着色依旧传达意图色。",
            })}
          </Callout>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Action", zh: "操作" })} leadsWithText>
        <SectionIntro>
          {t({
            en: "action puts one control at the end of the message. Where the box is too narrow for both, as on a phone, it goes under the message. A callout spans the width of its container.",
            zh: "action 在消息末尾放置一个控件。当提示框太窄、两者放不下时（例如在手机上），它移到消息下方。提示框撑满其容器的宽度。",
          })}
        </SectionIntro>
        <Specimen caption="action">
          <Callout
            intent="warning"
            title={t({ en: "Mailbox disconnected", zh: "邮箱已断开连接" })}
            action={
              <Button size="sm">
                {t({ en: "Reconnect", zh: "重新连接" })}
              </Button>
            }
          >
            {t({
              en: "New mail has not come in since Monday.",
              zh: "自周一以来没有收到新邮件。",
            })}
          </Callout>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection label={t({ en: "Icon", zh: "图标" })} leadsWithText>
        <SectionIntro>
          {t({
            en: "Override the built-in icon with any node, or pass icon={null} to drop it entirely.",
            zh: "可用任意节点覆盖内置图标，或传入 icon={null} 完全移除。",
          })}
        </SectionIntro>
        <Specimen caption={t({ en: "custom icon", zh: "自定义图标" })}>
          <Callout intent="primary" icon={<MegaphoneIcon weight="fill" />}>
            {t({
              en: "Swap in a Phosphor icon when an intent's default icon isn't specific enough.",
              zh: "当意图色的默认图标不够贴切时，可换用 Phosphor 图标。",
            })}
          </Callout>
        </Specimen>
        <Specimen caption={t({ en: "no icon", zh: "无图标" })}>
          <Callout intent="neutral" icon={null}>
            {t({
              en: "Drop the icon for a dense, text-first note where an icon would only add noise.",
              zh: "在以文字为主的紧凑提示中移除图标，避免图标造成干扰。",
            })}
          </Callout>
        </Specimen>
      </SpecimenSection>

      <SpecimenSection
        label={t({ en: "Dismissible", zh: "可关闭" })}
        leadsWithText
      >
        <SectionIntro>
          {t({
            en: "Pass onDismiss to add an inline close button. dismissLabel is required and names the button for screen readers.",
            zh: "将 onDismiss 与必填的 dismissLabel 搭配，即可添加带无障碍名称的行内关闭按钮。",
          })}
        </SectionIntro>
        <Specimen caption="onDismiss">
          <CalloutDismissSpecimen />
        </Specimen>
      </SpecimenSection>

      <PropsTable component="callout" />
    </>
  );
}

const styles = stylex.create({
  // A callout needs more room than a specimen track gives it by default.
  calloutGrid: {
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))",
  },
});
