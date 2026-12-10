import { SuitcaseRollingIcon } from "@phosphor-icons/react/dist/ssr/SuitcaseRolling";
import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import type { Metadata } from "next";
import { LandingPage } from "#src/landing/landing-page.tsx";
import { publicPageMetadata } from "#src/landing/public-page-metadata.ts";
import { NewTripEmptyAction } from "#src/new-trip/new-trip-button.tsx";
import { getTrips, getViewerId } from "#src/trips/get-trips.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const locale = validateLocale((await props.params).locale);
  if ((await getViewerId()) !== null) return {};
  return {
    title: {
      absolute: t({
        en: "Trips: one plan for everyone on the trip",
        zh: "旅行计划：同行的每个人，看同一份行程",
      }),
    },
    description: t({
      en: "A group’s trip on one page, day by day, on a phone: flights, places, food and lodging. It reads offline after one visit.",
      zh: "把结伴旅行按天放在一页上，手机上就能看：航班、景点、餐厅和住宿。打开过一次，离线也能看。",
    }),
    ...publicPageMetadata("/", locale),
  };
}

/**
 * The home page. A visitor who is not signed in sees the landing page. A
 * member sees a prompt beside the trip list when no trip is open; where the
 * screen has no room for both, the trip list is the page.
 */
export default async function HomePage() {
  const icon = <SuitcaseRollingIcon weight="bold" />;
  if ((await getViewerId()) === null) return <LandingPage />;
  if ((await getTrips()).length === 0) {
    return (
      <EmptyState
        level={2}
        icon={icon}
        title={t({ en: "No trips yet", zh: "还没有行程" })}
        description={t({
          en: "Make a trip, or join one with an invite link from its owner.",
          zh: "新建一个行程，或通过所有者的邀请链接加入一个。",
        })}
        action={<NewTripEmptyAction />}
      />
    );
  }
  return (
    <EmptyState
      level={2}
      icon={icon}
      title={t({ en: "Pick a trip", zh: "选择一个行程" })}
    />
  );
}
