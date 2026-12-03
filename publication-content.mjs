export const NEWSLETTER_SIGNUP_URL = 'https://flow-console-production.up.railway.app/newsletter';
export const LINKEDIN_NEWSLETTER_FOOTER = `Herramientas, pruebas y aprendizajes para trabajar con menos tareas repetitivas.
Una carta cada semana. Apúntate aquí:
${NEWSLETTER_SIGNUP_URL}`;

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const footer = new RegExp('(?:\\s*—\\s*)?' + LINKEDIN_NEWSLETTER_FOOTER.split(/\s+/).map(escape).join('\\s+') + '\\s*$');
// El cierre precargado es una plantilla, no contenido listo para publicar.
export function publicationBodyText(value) { return String(value || '').replace(footer, '').trim(); }
