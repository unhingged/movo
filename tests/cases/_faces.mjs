// What the tests about pictures need: a picture somebody has instead of their letter
/** The letter in the corner of the browser or the iPad, or nothing when it is a picture. */
export const corner = async (t) => (await t.page.locator(`${t.scope} .side .me .face`).innerText()).trim();
/** Presses one that somebody else has, as a finger does. It is still a button and says who has it, so Playwright would wait until it is free. */
export const tap = async (t, label) => { t.step = `tap "${label}"`; const b = await t.page.locator(`${t.scope} [role=radio][aria-label="${label}"]`).elementHandle({ timeout: 5000 }); await b.waitForElementState('stable'); await b.click({ force: true }); };
/** The sheet says the name of the chosen one, and right below who sees it. */
export const chosen = (t, name) => t.see(`${name} Everybody in this movo sees it.`);
