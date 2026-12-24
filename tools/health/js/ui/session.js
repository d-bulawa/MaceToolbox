// Session sheet: opens when a workout of the plan is clicked. Shows the session, then each exercise with
// a start/end drawing (ui/figure.js), sets × reps, the trained zones and three short steps. Sessions without
// exercises (runs, cardio, mobility) get general tips. Exercises unknown to the guide (e.g. from the AI
// coach) show their own steps, if the backend sent any, without a figure.
import { h, icon } from "./dom.js";
import { openPopover } from "./popover.js";
import { typeLabel } from "./common.js";
import { exerciseFigure } from "./figure.js";
import { EXERCISES, KIND_TIPS } from "../coach/exercises.js";
import { ZONE_LABEL } from "../data/muscles.js";
import { t, tx, fmtDay, fmtMinutes } from "../i18n.js";
import { parseYmd } from "../coach/plan.js";

const keyOf = (name) => (name && typeof name === "object" ? name.s : String(name || ""));

const captionsOf = (guide) => (guide.hold ? [t("Hold")] : guide.captions ? guide.captions.map(tx) : [t("Start"), t("End")]);

// The drawings are CC BY-SA 4.0: source, license and the note about changes have to stay visible.
const link = (text, href) => h("a", { href, target: "_blank", rel: "noopener", text });
const credits = () => h("p", { class: "hl-note hl-excredit" }, `${t("Illustrations")}: `,
  link("Everkinetic", "https://github.com/everkinetic/data"), ", ", link("Workout Guide (Bryl Lim)", "https://github.com/bryllim/workout-guide"), ", ",
  link("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0/"), `, ${t("adapted")}`);

function exerciseBlock(e) {
  const guide = EXERCISES[keyOf(e.name)];
  const name = tx(e.name);
  const steps = guide ? guide.steps.map(tx) : (Array.isArray(e.steps) ? e.steps.map(String) : []);
  return h("li", { class: "hl-exitem" },
    h("div", { class: "hl-exhead" },
      h("b", { text: name }),
      e.sets && e.reps ? h("span", { class: "hl-exdose", text: `${e.sets} × ${e.reps}` }) : null),
    guide ? exerciseFigure(guide.figure, captionsOf(guide), t("{name}: start and end position", { name })) : null,
    guide ? h("div", { class: "hl-tags" }, guide.zones.map((z) => h("span", { class: "m-tag", text: t(ZONE_LABEL[z]) }))) : null,
    steps.length ? h("ol", { class: "hl-steps" }, steps.map((s) => h("li", { text: s }))) : null);
}

export function openSession(session, anchor) {
  const tips = !session.exercises?.length ? (KIND_TIPS[session.kind] || KIND_TIPS.cardio) : null;
  openPopover({
    id: "session", anchor, label: tx(session.title), sheet: true,
    content: (close) => h("div", { class: "hl-sessionsheet" },
      h("div", { class: "hl-sshead" },
        h("span", { class: "hl-acticon", "aria-hidden": "true" }, icon(session.kind)),
        h("div", { class: "hl-sstitles" },
          h("h2", { class: "hl-h2", text: tx(session.title) }),
          h("span", { class: "hl-note", text: `${fmtDay(parseYmd(session.date), { year: true })} · ${session.time || ""} · ${typeLabel(session.kind)} · ${fmtMinutes(session.minutes)}` })),
        h("button", { type: "button", class: "m-circle hl-ssclose", "aria-label": t("Close"), title: t("Close"), onclick: close }, icon("close", { cls: "" }))),
      session.detail ? h("p", { class: "m-notice hl-ssdetail", text: tx(session.detail) }) : null,
      session.exercises?.length ? h("ol", { class: "hl-exlist" }, session.exercises.map(exerciseBlock)) : null,
      session.exercises?.some((e) => EXERCISES[keyOf(e.name)]) ? credits() : null,
      tips ? [h("div", { class: "m-section-title", text: t("Tips") }), h("ul", { class: "hl-steps" }, tips.map((x) => h("li", { text: tx(x) })))] : null),
  });
}
