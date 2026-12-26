// What a program's answer has to look like, before anything trusts it. Each of these is true or false of a value.
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const text = (v) => typeof v === "string";
export const textOrNull = (v) => v === null || text(v);
export const number = (v) => Number.isSafeInteger(v) && v >= 0;
export const yesOrNo = (v) => typeof v === "boolean";
export const texts = (v) => Array.isArray(v) && v.every(text);
export const maybe = (is) => (v) => v === undefined || is(v);
export const oneOf = (...all) => (v) => all.includes(v);
export const some = (is) => (v) => is(v) && v.length > 0;
export const listOf = (shape) => (v) => Array.isArray(v) && v.every((x) => fits(x, shape));
/** Whether an object has all of this: { key: what is true of it }. It may have more. */
export const fits = (v, shape) => isObj(v) && Object.entries(shape).every(([key, is]) => is(v[key]));
