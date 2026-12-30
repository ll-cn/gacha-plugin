import { renderTemplate } from "../render.js";
import { cancelRecalls } from "../../model/send.js";
import { registerRenderTarget } from "../../model/render.js";
import { startScheduler, stopScheduler } from "../../model/wish/banner.js";
import { flush } from "../../model/wish/store.js";
import { loadConfig } from "../../model/config.js";

// src/app/lifecycle.ts
let unregister;
const lifecycle = {
	onCreated() {
		if (unregister) return;
		loadConfig();
		unregister = registerRenderTarget("alemon-browser", renderTemplate);
		startScheduler();
	},
	onDispose() {
		stopScheduler();
		cancelRecalls();
		flush();
		unregister?.();
		unregister = void 0;
	}
};

export { lifecycle };