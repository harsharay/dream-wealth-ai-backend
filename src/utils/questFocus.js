import { buildFinancialMetricsPayload } from "./financialMetrics.js";

const STATUS_RANK = { risk: 0, watch: 1, strong: 2 };

const FOCUS_THEME_MAP = {
    emergency: "safety",
    debt: "liabilities",
    spending: "leaks",
    investing: "investments",
    future: "goals",
};

const toNumber = (value) => (Number.isFinite(value) ? value : Number(value) || 0);

/**
 * Mirror Overview checkup ranking so BE can pick a complementary system focus
 * the client cannot skip.
 */
export const buildCheckupItems = (data = {}, metrics = {}) => {
    const backend = buildFinancialMetricsPayload(data);
    const buffer = backend.emergencyBufferMonths || 0;
    const emi = backend.emiStressRatio || 0;
    const liabilities = data.liabilities || {};
    const assets = data.assets || {};
    const hasCreditCard = toNumber(liabilities.creditCardDebt) > 0;
    const stocksWithoutBuffer = toNumber(assets.stocks) > 0 && buffer < 3;
    const savingsRate = toNumber(metrics.savingsRate);
    const debtToIncome = toNumber(metrics.debtToIncomeRatio);
    const diversification = toNumber(metrics.assetDiversificationScore);

    const checkup = [
        {
            id: "emergency",
            title: "Emergency buffer",
            status: buffer >= 6 ? "strong" : buffer >= 3 ? "watch" : "risk",
            summary: `${buffer.toFixed(1)} months of expenses covered`,
        },
        {
            id: "debt",
            title: "Debt pressure",
            status:
                hasCreditCard || emi >= 0.4 || debtToIncome > 40
                    ? "risk"
                    : emi >= 0.25 || debtToIncome > 25
                      ? "watch"
                      : "strong",
            summary: hasCreditCard
                ? `Credit card debt outstanding`
                : `EMI stress ${(emi * 100).toFixed(0)}% · DTI ${debtToIncome.toFixed(0)}%`,
        },
        {
            id: "spending",
            title: "Spending & savings",
            status: savingsRate >= 30 ? "strong" : savingsRate >= 15 ? "watch" : "risk",
            summary: `Saving ${savingsRate.toFixed(0)}% of income`,
        },
        {
            id: "investing",
            title: "Investing readiness",
            status: stocksWithoutBuffer ? "risk" : diversification >= 50 ? "strong" : "watch",
            summary: stocksWithoutBuffer
                ? "Stocks without solid cash safety net"
                : `Diversification ${diversification.toFixed(0)}/100`,
        },
    ];

    if (backend.fiMetricAvailable && backend.fiRatio !== null && backend.targetRetirementCorpus !== null) {
        const pct = Math.round(backend.fiRatio * 100);
        checkup.push({
            id: "future",
            title: "Future / FI path",
            status: pct >= 25 ? "strong" : pct >= 5 ? "watch" : "risk",
            summary: `${pct}% of target corpus funded`,
        });
    }

    return checkup;
};

export const normalizeUserFocuses = (rawFocuses = [], checkup = []) => {
    if (!Array.isArray(rawFocuses)) return [];
    const byId = new Map(checkup.map((c) => [c.id, c]));

    return rawFocuses
        .slice(0, 2)
        .map((f) => {
            const base = byId.get(f?.id);
            if (!base) return null;
            const status = base.status;
            let intent = f?.intent || (status === "strong" ? "optimize" : "improve");
            if (status !== "strong") intent = "improve";
            if (
                status === "strong" &&
                !["optimize", "stress_test", "maintain_and_raise_bar"].includes(intent)
            ) {
                intent = "optimize";
            }
            return {
                id: base.id,
                title: base.title,
                status,
                summary: base.summary,
                intent,
                ...(typeof f?.note === "string" && f.note.trim()
                    ? { note: f.note.trim().slice(0, 120) }
                    : {}),
                role: "user",
                theme: FOCUS_THEME_MAP[base.id] || "general",
            };
        })
        .filter(Boolean);
};

export const pickSystemFocus = (checkup = [], userFocuses = []) => {
    const taken = new Set(userFocuses.map((f) => f.id));
    const remaining = checkup
        .filter((c) => !taken.has(c.id))
        .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);

    const pick = remaining[0];
    if (!pick) return null;

    return {
        id: pick.id,
        title: pick.title,
        status: pick.status,
        summary: pick.summary,
        intent: pick.status === "strong" ? "optimize" : "improve",
        role: "system",
        theme: FOCUS_THEME_MAP[pick.id] || "general",
    };
};

/** Flat list with `role` on each item — no duplicated user/system/all trees. */
export const resolveQuestFocuses = (data, metrics, rawUserFocuses) => {
    const checkup = buildCheckupItems(data, metrics);
    const user = normalizeUserFocuses(rawUserFocuses, checkup);
    const system = pickSystemFocus(checkup, user);
    return [...user, ...(system ? [system] : [])];
};

export const userFocusesOf = (focuses = []) => focuses.filter((f) => f?.role === "user");

/** Accept flat array (preferred) or legacy `{ user, system, all }` payloads. */
export const normalizeFocusesPayload = (focuses, data, metrics, user_focuses) => {
    if (Array.isArray(focuses) && focuses.length) return focuses;
    if (focuses?.all?.length) return focuses.all;
    if (Array.isArray(user_focuses) || focuses?.user) {
        return resolveQuestFocuses(data, metrics, user_focuses || focuses?.user);
    }
    return [];
};

export const focusFingerprint = (userFocuses = []) =>
    userFocuses
        .map((f) => `${f.id}:${f.intent}:${f.note || ""}`)
        .sort()
        .join("|");

export { FOCUS_THEME_MAP };
