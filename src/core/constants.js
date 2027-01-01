export const NINE_TABLE = {
    META: {
        INDEX: {
            ROWID: 0,
            ROW_STATE: 1,
            FILTER: 2,
            GROUP: 3,
            // SELECT: 2,
            // EXPAND: 3
        }
    },
    ROW_STATE: {
        EMPTY: 0,
        NORMAL: 1,
        INSERT: 2,
        UPDATE: 3,
        DELETE: 9
    },
    EVENT: {
        LOAD: "load",
        DATA_CHANGED: "data-changed",
        ROW_ADDED: "row-added",
        ROW_REMOVED: "row-removed",
        ROW_UPDATED: "row-updated",
        CELL_BUTTON_CLICK:  "cell-button-click",
        CELL_LINK_CLICK:  "cell-link-click",
        CELL_CHANGED:  "cell-changed",
    },
};