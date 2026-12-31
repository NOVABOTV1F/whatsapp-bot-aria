// Owner identity is intentionally fixed to the number explicitly authorized by the project owner.
export const OWNER_NUMBER = '6285194654911';
export const normalizePhone = value => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
