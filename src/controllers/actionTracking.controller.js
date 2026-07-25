import { supabase } from "../config/supabase.js";
import { logger } from "../utils/logger.js";

/**
 * mission_data JSONB shape (no extra LLM):
 * {
 *   duration_weeks, focuses, focus_ids, start_snapshot,
 *   check_ins: [{ week_index, items, pulse, note?, created_at }],
 *   last_check_in_at
 * }
 */
export const createTracking = async (req, res) => {
    try {
        const {
            action_text,
            action_items,
            target_amount,
            duration_weeks,
            focuses,
            focus_ids,
            start_snapshot,
            vision,
            difficulty,
        } = req.body;

        logger.info("simulator_track_request", {
            user_id: req.user.id,
            has_text: !!action_text,
            items_count: action_items?.length,
            duration_weeks,
        });

        const mission_data = {
            duration_weeks: duration_weeks || 12,
            focuses: Array.isArray(focuses) ? focuses : [],
            focus_ids: Array.isArray(focus_ids) ? focus_ids : [],
            start_snapshot: start_snapshot || null,
            vision: vision || null,
            difficulty: difficulty || null,
            check_ins: [],
            last_check_in_at: null,
        };

        const row = {
            user_id: req.user.id,
            action_text,
            action_items,
            target_amount,
            progress: 0,
            status: "in_progress",
            start_date: new Date().toISOString(),
            mission_data,
        };

        let { data, error } = await supabase.from("action_tracking").insert(row).select("*").single();

        // Fallback if mission_data column is not migrated yet
        if (error && /mission_data/i.test(error.message || "")) {
            logger.warn("simulator_track_mission_data_column_missing", { message: error.message });
            const legacy = { ...row };
            delete legacy.mission_data;
            // Pack meta into first action_items sentinel if needed — store under simulator by embedding
            const packedItems = Array.isArray(action_items)
                ? [...action_items, { __mission_data: mission_data, text: "", impact: 0 }]
                : action_items;
            const retry = await supabase
                .from("action_tracking")
                .insert({ ...legacy, action_items: packedItems })
                .select("*")
                .single();
            data = retry.data;
            error = retry.error;
        }

        if (error) throw error;
        res.json({ success: true, track: data });
    } catch (err) {
        logger.error("simulator_track_error", err, { user_id: req.user.id });
        res.status(500).json({ error: err.message });
    }
};

export const listTracking = async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("action_tracking")
            .select("*")
            .eq("user_id", req.user.id)
            .order("start_date", { ascending: false });
        if (error) throw error;
        res.json((data || []).map(normalizeTrackRow));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

const normalizeTrackRow = (row) => {
    if (!row) return row;
    let mission_data = row.mission_data || null;
    let action_items = row.action_items;

    if (!mission_data && Array.isArray(action_items)) {
        const packed = action_items.find((i) => i && i.__mission_data);
        if (packed) {
            mission_data = packed.__mission_data;
            action_items = action_items.filter((i) => !(i && i.__mission_data));
        }
    }

    return { ...row, action_items, mission_data };
};

export const updateTracking = async (req, res) => {
    try {
        const { progress, status, action_items, mission_data, check_in } = req.body;
        const payload = { last_update: new Date().toISOString() };
        if (progress !== undefined) payload.progress = progress;
        if (status !== undefined) payload.status = status;
        if (action_items !== undefined) payload.action_items = action_items;

        // Append check-in into mission_data when provided
        if (check_in || mission_data !== undefined) {
            const { data: existing, error: fetchErr } = await supabase
                .from("action_tracking")
                .select("*")
                .eq("id", req.params.id)
                .eq("user_id", req.user.id)
                .single();
            if (fetchErr) throw fetchErr;

            const normalized = normalizeTrackRow(existing);
            let nextMeta = mission_data !== undefined
                ? mission_data
                : normalized.mission_data || {
                      duration_weeks: 12,
                      focuses: [],
                      focus_ids: [],
                      start_snapshot: null,
                      check_ins: [],
                      last_check_in_at: null,
                  };

            if (check_in) {
                const checkIns = Array.isArray(nextMeta.check_ins) ? [...nextMeta.check_ins] : [];
                const filtered = checkIns.filter((c) => c.week_index !== check_in.week_index);
                filtered.push({
                    ...check_in,
                    created_at: check_in.created_at || new Date().toISOString(),
                });
                nextMeta = {
                    ...nextMeta,
                    check_ins: filtered.sort((a, b) => a.week_index - b.week_index),
                    last_check_in_at: new Date().toISOString(),
                };
            }

            payload.mission_data = nextMeta;

            // Legacy pack if column missing on update
            const { error } = await supabase
                .from("action_tracking")
                .update(payload)
                .eq("id", req.params.id)
                .eq("user_id", req.user.id);

            if (error && /mission_data/i.test(error.message || "")) {
                const items = Array.isArray(action_items)
                    ? action_items
                    : Array.isArray(normalized.action_items)
                      ? normalized.action_items.filter((i) => !(i && i.__mission_data))
                      : [];
                const legacyPayload = {
                    last_update: payload.last_update,
                    progress: payload.progress,
                    status: payload.status,
                    action_items: [...items, { __mission_data: nextMeta, text: "", impact: 0 }],
                };
                const retry = await supabase
                    .from("action_tracking")
                    .update(legacyPayload)
                    .eq("id", req.params.id)
                    .eq("user_id", req.user.id);
                if (retry.error) throw retry.error;
                return res.json({ success: true, mission_data: nextMeta });
            }

            if (error) throw error;
            return res.json({ success: true, mission_data: nextMeta });
        }

        const { error } = await supabase
            .from("action_tracking")
            .update(payload)
            .eq("id", req.params.id)
            .eq("user_id", req.user.id);
        if (error) throw error;
        res.json({ success: true });
    } catch (err) {
        logger.error("simulator_track_update_error", err);
        res.status(500).json({ error: err.message });
    }
};
