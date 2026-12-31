"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import { Card } from "@tuja/ui/components/card";
import { useCaustic } from "@tuja/ui/hooks/use-caustic";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { useState } from "react";

function DoneCard({ lit }: { lit: boolean }) {
  const lightRef = useCaustic();
  return (
    <Card
      ref={lit ? lightRef : undefined}
      data-effect-content=""
      css={styles.card}
    >
      <p css={[typeRole.h1, styles.words]}>
        {t({ en: "All done.", zh: "都做完了。" })}
      </p>
    </Card>
  );
}

/** A card that light falls into each time the reader presses the button. */
export function CausticSpecimen() {
  const [runs, setRuns] = useState(0);
  return (
    <div css={[stack.item, styles.specimen]}>
      <DoneCard key={runs} lit={runs > 0} />
      <Button
        look="outline"
        onClick={() => {
          setRuns(runs + 1);
        }}
      >
        {t({ en: "Let the light in", zh: "让光照进来" })}
      </Button>
    </div>
  );
}

const styles = stylex.create({
  specimen: {
    alignItems: "center",
  },
  card: {
    inlineSize: "100%",
    minBlockSize: "20rem",
    justifyContent: "flex-end",
  },
  words: {
    margin: 0,
  },
});
