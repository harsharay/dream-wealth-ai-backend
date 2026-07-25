/**
 * Quest LLM budget (token-lean).
 * Only these Quest steps may call the model:
 * - POST /api/simulator/questions
 * - POST /api/simulator/recommend
 * Insights (/api/insights) is separate from Quest.
 *
 * Never add LLM calls for: week expansion, check-ins, progress copy, outcome deltas.
 * Enrich recommend JSON (cadence, focus_ids) inside the existing recommend call only.
 */
export const QUEST_LLM_ALLOWED = ["questions", "recommend"];
