// A throwaway test chain shaped like Apple's (root → intermediate with the WWDR marker OID →
// leaf with the receipt-signing marker OID). Test-only keys — the same fixture RealShift,
// AgentShift and FundShift appleIap tests use. Never trusted outside tests: the real
// verifier pins Apple Root CA G3 and these certs carry a different fingerprint.
import { createPrivateKey, sign, X509Certificate } from "node:crypto";

export const ROOT = "MIIBbDCCARKgAwIBAgIUIAvczF57v0IqishcYxGY/nHsvXEwCgYIKoZIzj0EAwIwFDESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI2MTAyNTE4MzIwM1oXDTQ2MTAyMDE4MzIwM1owFDESMBAGA1UEAwwJVGVzdCBSb290MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEoj2Hz8+FagAHE9KeaedK0PjIBG8zEMS9uSySFyBgFdA9Q/5wuuwwkGnl4JvwYC3LyqxP2seea0x9P5a07I1JKqNCMEAwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAQYwHQYDVR0OBBYEFNDmyWhutE+TnX7nkK9VwE+B6VdnMAoGCCqGSM49BAMCA0gAMEUCIAbECvPwzMgFpOsJIp4PFU8HgPambNVBoTM5izvjhnCwAiEAs5PhSdiqOSajsx7bT2O0/BWtkce2OG5GbMxUl4XlZbA=";
export const INTER = "MIIBoDCCAUWgAwIBAgIUR1sbt70HbJEOjgwXgKwMSCzHDQ4wCgYIKoZIzj0EAwIwFDESMBAGA1UEAwwJVGVzdCBSb290MB4XDTI2MTAyNTE4MzIwM1oXDTQ1MTIyNDE4MzIwM1owFDESMBAGA1UEAwwJVGVzdCBXV0RSMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEZFqAe0yn9eVdZP80n8QRb/i65Q2FbcQN2uW88yNRZgMKKfV1fEd7CI++3Epq4gkk5E5SOATVBgJeceshAlKuTaN1MHMwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAQYwEAYKKoZIhvdjZAYCAQQCBQAwHQYDVR0OBBYEFDOdKWv6ek8wjNZ+wes/kzhf7hKrMB8GA1UdIwQYMBaAFNDmyWhutE+TnX7nkK9VwE+B6VdnMAoGCCqGSM49BAMCA0kAMEYCIQD2TCjf2Cgs5zDMhfetrqNO9jFFS915oOSbfQ1yUw5iXAIhAJqgwpCLOLx4vSpSGHfoXhpdATidH7/Slsa9rDpfSWmS";
export const LEAF = "MIIBmzCCAUKgAwIBAgIUa57ZMiEJLPRFRzsaK9/1R9CWAOAwCgYIKoZIzj0EAwIwFDESMBAGA1UEAwwJVGVzdCBXV0RSMB4XDTI2MTAyNTE4MzIwM1oXDTQ1MTIyNDE4MzIwM1owFDESMBAGA1UEAwwJVGVzdCBMZWFmMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEPs/lMXBy/rz3P7oXsIGzwu/JlAL1HjoAzzG6HpVCzIU7kEZGqvscKOYuz1lESPYZ27EBpYwYGjBVc41j+93e3KNyMHAwDAYDVR0TAQH/BAIwADAOBgNVHQ8BAf8EBAMCB4AwEAYKKoZIhvdjZAYLAQQCBQAwHQYDVR0OBBYEFDaLlBpzEsohhOWXMQ6/q3QcCPbCMB8GA1UdIwQYMBaAFDOdKWv6ek8wjNZ+wes/kzhf7hKrMAoGCCqGSM49BAMCA0cAMEQCIAEK13sO6urG6tUDp2bLyADfC4+TSkdJlavSMmMamMB8AiA5IYispOiGA6tgcFAtyxTgO/Dh5tKqllYYWBXpFpglmg==";
export const LEAF_KEY = `-----BEGIN EC PRIVATE KEY-----
MHcCAQEEIOSmjNF4y/d54630pWVAAoRxCGXQkojcYNADb2bFcO6ioAoGCCqGSM49
AwEHoUQDQgAEPs/lMXBy/rz3P7oXsIGzwu/JlAL1HjoAzzG6HpVCzIU7kEZGqvsc
KOYuz1lESPYZ27EBpYwYGjBVc41j+93e3A==
-----END EC PRIVATE KEY-----`;
export const ROOT_FP = new X509Certificate(Buffer.from(ROOT, "base64")).fingerprint256;

/** Sign a payload with the test leaf, shaped exactly like an Apple JWS. */
export function jws(payload: object, x5c: string[] = [LEAF, INTER, ROOT]): string {
  const h = Buffer.from(JSON.stringify({ alg: "ES256", x5c })).toString("base64url");
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const s = sign("sha256", Buffer.from(`${h}.${p}`), { key: createPrivateKey(LEAF_KEY), dsaEncoding: "ieee-p1363" });
  return `${h}.${p}.${s.toString("base64url")}`;
}
