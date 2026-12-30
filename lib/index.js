import router_default from "./router.js";
import { lifecycle } from "./app/lifecycle.js";
import { defineChildren } from "alemonjs";

// src/index.ts
var src_default = defineChildren({
	register() {
		return { response: router_default };
	},
	...lifecycle
});

export { src_default as default };