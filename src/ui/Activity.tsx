// The activity feed: who changed what and when, newest first. Each line puts
// the photo first, so a cut line loses the end of the phrase rather than the
// name, and its tooltip holds the whole line. A line about photos in this
// catalogue opens the one or selects the several; any other line is text, not
// a button, laid out as the kit's rows are.

import { useT } from "../i18n";
import { React, session, ui } from "../rt";
import { ago } from "./format";

const PAGE = 12;

/** A line that opens nothing: the kit's row look, without its button. */
function TextRow({ label, detail }: { label: string; detail: string }) {
  const { Text } = ui;
  return (
    <li title={label} style={{ listStyle: "none", display: "flex", alignItems: "center", gap: 8, padding: "4px 8px", minWidth: 0 }}>
      <span style={{ flex: 1, minWidth: 0, display: "flex" }}>
        <Text size="xs" tone="secondary" truncate>
          {label}
        </Text>
      </span>
      <Text size="xs" tone="muted">
        {detail}
      </Text>
    </li>
  );
}

export function ActivitySection({ now }: { now: number }) {
  const { Button, List, ListRow, Section, Stack, Text } = ui;
  const t = useT();
  const [shown, setShown] = React.useState(PAGE);
  const items = session.activity(shown + 1);
  return (
    <Section title={t("Activity")}>
      {items.length === 0 ? (
        <Text size="xs" tone="muted">{t("No changes yet.")}</Text>
      ) : (
        <Stack gap={4}>
          <List ariaLabel={t("Activity")}>
            {items.slice(0, shown).map((item) => {
              const text = item.where
                ? t("{where}: {who} {what}", { where: item.where, who: item.who, what: item.what })
                : t("{who} {what}", { who: item.who, what: item.what });
              const found = session.photoIdsFor(item.photos).length;
              if (found === 0) return <TextRow key={item.key} label={text} detail={ago(item.at, now)} />;
              return (
                <ListRow
                  key={item.key}
                  label={text}
                  detail={ago(item.at, now)}
                  title={found === 1 ? t("{line}. Click to open the photo.", { line: text }) : t("{line}. Click to select them.", { line: text })}
                  onClick={() => session.openPhotos(item.photos)}
                />
              );
            })}
          </List>
          {items.length > shown && (
            <Button size="sm" variant="ghost" onClick={() => setShown(shown + PAGE * 2)}>
              {t("Show more")}
            </Button>
          )}
        </Stack>
      )}
    </Section>
  );
}
