// Temporary account storage using the browser (localStorage).
// Will be replaced by a real backend later.
const STORAGE_KEY = "replate_accounts";

export function getAccounts() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

export function emailExists(email) {
  return getAccounts().some(
    (account) => account.email.toLowerCase() === email.toLowerCase()
  );
}

export function saveAccount(account) {
  if (emailExists(account.email)) {
    throw new Error("An account with this email already exists.");
  }

  // Passwords are NOT stored in the browser (US42: never store plaintext passwords).
  // Secure password hashing will be handled by the backend.
  const { password: _password, ...safeAccount } = account;

  const newAccount = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    ...safeAccount,
  };

  const accounts = getAccounts();
  accounts.push(newAccount);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
  return newAccount;
}