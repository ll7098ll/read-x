// Symbol metadata cannot be supplied by a JSON request. JSON.stringify omits it.
export const RESPONSE_STATUS = Symbol('readx.http.response-status');
export const CREDENTIAL_REJECTED = Symbol('readx.http.credential-rejected');

export const EXPECTED_ACCOUNT_HEADER = 'x-readx-expected-account';
export const SESSION_ACCOUNT_CHANGED = 'SESSION_ACCOUNT_CHANGED';
