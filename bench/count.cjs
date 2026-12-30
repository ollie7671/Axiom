// One encoding call per message so adjacent requests can't share token boundaries.
const fs = require("node:fs");
const { encode } = require("gpt-tokenizer/encoding/o200k_base");
const strings = JSON.parse(fs.readFileSync(0, "utf8"));
console.log(JSON.stringify(strings.map(s => encode(s).length)));
