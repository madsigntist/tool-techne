/**
 * The {{MODULE_TITLE}} module's panel actions. The panel loads them at
 * start as "{{MODULE}}.<name>" (panel-core loadModules), so two modules
 * may use the same name. Each builds an argument list from checked input;
 * a bad value throws, and nothing runs. Nothing reaches a shell.
 */

/** Action name to argument list. */
export const ACTIONS = {
  status: () => ['modules/{{MODULE}}/scripts/status.mjs'],
};

/** Actions that change something outside this computer: typed confirm. */
export const LIVE = [];
