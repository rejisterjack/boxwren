export function validEmail(email: string): boolean {
  return (
    Buffer.byteLength(email) <= 320 &&
    email.split("@").length === 2 &&
    !email.startsWith("@") &&
    !email.endsWith("@") &&
    !/\s/.test(email)
  );
}
