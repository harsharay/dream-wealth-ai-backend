const formatFocusLine = (f) => {
    const note = f.note ? ` Note: ${f.note}` : "";
    return `- id=${f.id} [${f.role || "user"}] ${f.title} (${f.status}, intent=${f.intent}, theme=${f.theme || "?"}): ${f.summary}.${note}`;
};

export const buildSimulatorRecommendPrompt = ({ qna, metrics, data, focuses = [] }) => {
    const qnaStr = (qna || []).map((q) => `- ${q.question} -> ${q.answer}`).join("\n");
    const systemFocus = focuses.find((f) => f.role === "system");
    const focusIds = focuses.map((f) => f.id).filter(Boolean);

    const focusBlock = focuses.length
        ? `
Quest focuses (use these exact ids in focus_ids):
${focuses.map(formatFocusLine).join("\n")}

Path design rules:
- Path 1 MUST primarily solve the first user focus.
- Path 2 MUST primarily solve the second user focus.
- Path 3 may blend the system focus${systemFocus ? ` (${systemFocus.title})` : ""} with leftover gaps, or sequence conflicting focuses.
- Each path: set focus_ids to 1-3 ids from: ${focusIds.join(", ") || "(none)"}.
- Each action_item: set cadence to setup | weekly | verify (setup=early weeks, weekly=habit, verify=final weeks).
`
        : "";

    return `Indian finance coach. Profile: NW=${metrics?.netWorth}, SR=${metrics?.savingsRate}%, Risk=${data?.riskAppetite}.
${focusBlock}
Answers:
${qnaStr || "(none)"}

Give EXACTLY 3 personalized action paths. duration_weeks should fit the plan (typically 8-16). Indian context. No generic advice. Numbers in ₹.

Each path: title; description; vision "Current: X -> Future: Y"; 3 impact_bullets; 3 action_items with text, impact 1-10, cadence; difficulty Easy|Medium|Hard; duration_weeks; target_amount; focus_ids.

Return ONLY JSON:
{"recommendations":[{"title":"","description":"","vision":"Current: X -> Future: Y","impact_bullets":["","",""],"difficulty":"Easy","duration_weeks":12,"target_amount":0,"focus_ids":["emergency"],"action_items":[{"text":"","impact":1,"cadence":"setup"}]}]}`;
};
