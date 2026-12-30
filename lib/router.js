import { createContext } from "./event.js";
import { Router, useEvent } from "alemonjs";
import { admin, gacha, help, pool, record } from "../model/commands.js";

// src/router.ts
const router = Router.create();
const events = ["message.create", "private.message.create"];
function register(commands, load) {
	for (const { reg, fnc } of commands.rule) router.res({
		events: [...events],
		regular: reg
	}, async () => {
		const handler = (await load())[fnc];
		return { default: async () => {
			const [ref] = useEvent({ selects: [...events] });
			await handler(createContext(ref.current));
		} };
	});
}
register(help, () => import("../model/features/help/handlers.js"));
register(admin, () => import("../model/features/admin/handlers.js"));
register(record, () => import("../model/features/record/handlers.js"));
register(pool, () => import("../model/features/pool/handlers.js"));
register(gacha, () => import("../model/features/gacha/handlers.js"));
var router_default = router.define;

export { router_default as default };