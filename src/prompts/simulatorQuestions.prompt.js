// Themes the questions should span. Keep short — every token counts.
const THEMES = [
    "liabilities",
    "leaks",
    "insurance",
    "investments",
    "tax",
    "goals",
    "safety",
];

/** Bump when prompt semantics change so cache keys invalidate. */
export const QUESTIONS_PROMPT_VERSION = "focus-v3";

const askedThemes = (history = []) =>
    Array.from(new Set(history.map((h) => h?.theme).filter(Boolean)));

const askedQs = (history = []) =>
    history.map((h) => `- ${h.question} -> ${h.answer ?? "?"}`).join("\n");

const formatFocusLine = (f, index) => {
    const note = f.note ? ` User note: ${f.note}.` : "";
    return `${index + 1}. role=${f.role || "user"} theme="${f.theme}" id=${f.id} | ${f.title} | status=${f.status} intent=${f.intent} | fact: ${f.summary}.${note}`;
};

const profileLine = (metrics, data) => {
    const income = data?.monthlyIncome;
    const nw = metrics?.netWorth;
    const sr = metrics?.savingsRate;
    const dti = metrics?.debtToIncomeRatio;
    return `Profile: income=${income ?? "?"}, NW=${nw ?? "?"}, SR=${sr ?? "?"}% , DTI=${dti ?? "?"}% , risk=${data?.riskAppetite ?? "?"}.`;
};

export const buildSimulatorQuestionsPrompt = ({
    metrics,
    data,
    force_refresh,
    conversation_history = [],
    count = 3,
    focuses = [],
    coverageRetry = false,
}) => {
    const used = askedThemes(conversation_history);
    const remainingThemes = THEMES.filter((t) => !used.includes(t) && !focuses.some((f) => f.theme === t));
    const history = conversation_history.length ? `\nAlready asked:\n${askedQs(conversation_history)}` : "";
    const refresh = force_refresh ? "\nFresh campaign — avoid prior phrasings." : "";

    const mandatoryThemes = focuses.map((f) => f.theme).filter(Boolean);
    // Prefer fillers that help design an action path for the focuses (capacity/protection), not random tax.
    const preferredFillers = ["insurance", "leaks", "liabilities", "tax"].filter(
        (t) => !mandatoryThemes.includes(t)
    );
    const fillerThemes = [
        ...preferredFillers.filter((t) => remainingThemes.includes(t) || !used.includes(t)),
        ...remainingThemes.filter((t) => !preferredFillers.includes(t)),
    ];
    const fillerCount = Math.max(0, count - mandatoryThemes.length);

    const focusBlock = focuses.length
        ? `
FOCUS SLOTS (mandatory — first ${mandatoryThemes.length} questions, this order):
${focuses.map(formatFocusLine).join("\n")}

Question-writing rules:
- Do NOT restate the focus fact as the question ("You have X…"). The UI already showed that. Ask for a DECISION, CONSTRAINT, CAPACITY, or TRADEOFF we cannot know from the numbers.
- Good: "How much can you park into liquid FDs each month?" / "Will you pause new equity buys until buffer hits 6 months?"
- Bad: "You only have 2.8 months emergency fund. How will you reach 6 months?"
- Intent guide: improve = unblock the gap; optimize = raise the bar; stress_test = resilience under shock; maintain_and_raise_bar = protect then step up.
- Options: exactly 3, mutually exclusive, max 7 words, concrete (₹ amounts / timelines / yes-no style choices).
- Filler question(s) (${fillerCount}): pick from [${fillerThemes.slice(0, 4).join(", ") || "none"}] only if it helps execute the focuses (e.g. insurance while building buffer). Skip irrelevant tax/lifestyle filler.
- Themes for slots 1..${mandatoryThemes.length} MUST be exactly: ${mandatoryThemes.join(", ")}.
${coverageRetry ? "\nRETRY: previous output missed mandatory themes or parroted facts. Fix both.\n" : ""}`
        : `\nGenerate exactly ${count} crisp decision questions across DIFFERENT themes from: ${(remainingThemes.length ? remainingThemes : THEMES).join(", ")}.`;

    return `Indian wealth coach designing a 12-week action quest.
${profileLine(metrics, data)}${refresh}${history}
${focusBlock}
Output exactly ${count} questions. Max 16 words each. Indian terms (Lakhs, EMI, SIP, FD, 80C). No lectures.

Return ONLY JSON:
{"questions":[{"theme":"safety","q":"How much can you add to liquid FDs monthly?","options":["Under ₹10k","₹10k to ₹25k","Above ₹25k"]}]}`;
};

/** True when every focus theme appears at least once in the question list. */
export const questionsCoverFocuses = (questions = [], focuses = []) => {
    if (!focuses.length) return true;
    const themes = new Set(questions.map((q) => q?.theme).filter(Boolean));
    return focuses.every((f) => f?.theme && themes.has(f.theme));
};

/**
 * Reorder so mandatory focus themes appear first (in focus order), then fillers.
 * Does not invent missing themes — only sorts what the model returned.
 */
export const orderQuestionsByFocuses = (questions = [], focuses = []) => {
    if (!focuses.length) return questions;
    const used = new Set();
    const ordered = [];

    for (const focus of focuses) {
        const idx = questions.findIndex((q, i) => !used.has(i) && q.theme === focus.theme);
        if (idx >= 0) {
            used.add(idx);
            ordered.push(questions[idx]);
        }
    }

    questions.forEach((q, i) => {
        if (!used.has(i)) ordered.push(q);
    });

    return ordered;
};
