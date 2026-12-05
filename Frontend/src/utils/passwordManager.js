export async function offerPasswordSave(email, password, name) {
  if (
    !window.isSecureContext ||
    typeof window.PasswordCredential !== 'function' ||
    typeof navigator.credentials?.store !== 'function'
  ) {
    return false;
  }

  const credential = new window.PasswordCredential({
    id: email,
    password,
    name
  });

  await navigator.credentials.store(credential);
  return true;
}
