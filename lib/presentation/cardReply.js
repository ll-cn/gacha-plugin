import { Format, ResultCode } from "alemonjs";

// src/presentation/cardReply.ts
function withButtons(format, rows) {
	if (!rows.length || typeof Format.createButtonGroup !== "function") return format;
	const group = Format.createButtonGroup();
	rows.forEach((row, index) => {
		group.addRow();
		for (const [label, command] of row) group.addButton(label, command, {
			type: "command",
			autoEnter: true,
			style: index === 0 ? "blue" : "gray",
			rawData: {}
		});
	});
	return format.addButtonGroup(group);
}
async function sendCard(event, message, images, rows, fallback) {
	const send = (format) => message.send({
		format,
		replyId: event.MessageId
	});
	const picture = () => {
		const format = Format.create();
		for (const image of images) format.addImage(image);
		return format;
	};
	const rejected = (receipts) => {
		if (!receipts?.length) return false;
		return receipts.every((item) => item && item.code !== ResultCode.Ok && (item.media?.stage === "prepare" || item.media && "rejectedBeforeDelivery" in item.media && item.media.rejectedBeforeDelivery === true || item.message === "媒体上传失败"));
	};
	const commands = rows.flat().map(([, command]) => command).join("\n");
	if (images.length) {
		const results = await send(withButtons(picture(), rows));
		if (!rejected(results)) return results;
		if (images.length > 1) {
			const receipts = [];
			for (const image of images.slice(0, -1)) {
				const page = await send(Format.create().addImage(image));
				if (rejected(page)) return send(withButtons(Format.create().addText(fallback), rows));
				receipts.push(...page);
			}
			const last = await sendCard(event, message, images.slice(-1), rows, fallback);
			return [...receipts, ...last];
		}
		if (results.some((item) => [
			"MESSAGE_COMBINATION_UNSUPPORTED",
			"MEDIA_QUOTA_EXCEEDED",
			"MEDIA_USAGE_UNSUPPORTED"
		].includes(item.media?.reason ?? ""))) {
			const plain = await send(picture().addText("\n" + commands));
			if (!rejected(plain)) return plain;
		}
	}
	const text = await send(withButtons(Format.create().addText(fallback), rows));
	if (!rejected(text)) return text;
	return send(Format.create().addText(fallback + "\n" + commands));
}

export { sendCard };