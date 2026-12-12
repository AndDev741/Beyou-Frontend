/**
 * The assistant's notifications on one phone: on, off, sign-out and the renewal at start.
 *
 * The rule under test everywhere is that the phone and the server agree. The phone keeps the
 * token it registered, the server keeps a row for it, and every way out takes the token back
 * from the server AND kills it at Firebase, so a row the server was never told about dies by
 * itself. A phone left registered would keep announcing the notes of an account that left.
 */
const mockBuilt = jest.fn(() => true);
jest.mock('../src/push/pushBuild', () => ({ isPushBuilt: () => mockBuilt() }));

const mockRegister = jest.fn();
const mockForget = jest.fn();
jest.mock('@beyou/api/notification/pushApi', () => ({
  registerPushDevice: (token: string, platform: string) => mockRegister(token, platform),
  forgetPushDevice: (token: string) => mockForget(token),
}));

const mockChannel = jest.fn((_name: string) => Promise.resolve());
const mockPermission = jest.fn();
const mockAsk = jest.fn();
const mockToken = jest.fn();
const mockDrop = jest.fn();
jest.mock('../src/push/pushDevice', () => ({
  ensureAssistantChannel: (name: string) => mockChannel(name),
  pushPermission: () => mockPermission(),
  askPushPermission: () => mockAsk(),
  deviceToken: () => mockToken(),
  dropDeviceToken: () => mockDrop(),
}));

const mockKept: { token: string | null; leftover: string | null } = { token: null, leftover: null };
jest.mock('../src/push/pushStore', () => ({
  loadPushToken: () => Promise.resolve(mockKept.token),
  savePushToken: (token: string | null) => {
    mockKept.token = token;
    return Promise.resolve();
  },
  loadLeftoverToken: () => Promise.resolve(mockKept.leftover),
  saveLeftoverToken: (token: string | null) => {
    mockKept.leftover = token;
    return Promise.resolve();
  },
}));

import {
  __resetAssistantPush,
  isAssistantPushOn,
  renewAssistantPush,
  signOutAssistantPush,
  subscribeAssistantPush,
  syncAssistantPush,
  turnOffAssistantPush,
  turnOnAssistantPush,
} from '../src/push/assistantPush';

const flush = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  jest.clearAllMocks();
  __resetAssistantPush();
  mockKept.token = null;
  mockKept.leftover = null;
  mockBuilt.mockReturnValue(true);
  mockPermission.mockResolvedValue('granted');
  mockAsk.mockResolvedValue(true);
  mockToken.mockResolvedValue('token-1');
  mockDrop.mockResolvedValue(true);
  mockRegister.mockResolvedValue({});
  mockForget.mockResolvedValue({});
});

describe('turning on', () => {
  it('registers the token and remembers it', async () => {
    const heard = jest.fn();
    subscribeAssistantPush(heard);

    const outcome = await turnOnAssistantPush('Assistant');

    expect(outcome).toEqual({ status: 'on' });
    expect(mockRegister).toHaveBeenCalledWith('token-1', 'ANDROID');
    expect(mockKept.token).toBe('token-1');
    expect(isAssistantPushOn()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('creates the channel before it asks for the permission', async () => {
    mockPermission.mockResolvedValue('askable');
    const order: string[] = [];
    mockChannel.mockImplementation(() => {
      order.push('channel');
      return Promise.resolve();
    });
    mockAsk.mockImplementation(() => {
      order.push('ask');
      return Promise.resolve(true);
    });

    await turnOnAssistantPush('Assistant');

    // Android 13 only shows its sheet to an app that already has a channel.
    expect(order).toEqual(['channel', 'ask']);
    expect(mockChannel).toHaveBeenCalledWith('Assistant');
  });

  it('does not ask a person who already allowed it', async () => {
    await turnOnAssistantPush('Assistant');

    expect(mockAsk).not.toHaveBeenCalled();
  });

  it('stays off when the person says no', async () => {
    mockPermission.mockResolvedValue('askable');
    mockAsk.mockResolvedValue(false);

    expect(await turnOnAssistantPush('Assistant')).toEqual({ status: 'denied' });
    expect(mockRegister).not.toHaveBeenCalled();
    expect(mockKept.token).toBeNull();
    expect(isAssistantPushOn()).toBe(false);
  });

  it('says so when the system will not ask again', async () => {
    mockPermission.mockResolvedValue('blocked');

    expect(await turnOnAssistantPush('Assistant')).toEqual({ status: 'blocked' });
    expect(mockAsk).not.toHaveBeenCalled();
    expect(mockToken).not.toHaveBeenCalled();
  });

  it('fails without a token', async () => {
    mockToken.mockResolvedValue(null);

    expect(await turnOnAssistantPush('Assistant')).toEqual({ status: 'failed' });
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('remembers nothing when the server refuses the token', async () => {
    mockRegister.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    expect(await turnOnAssistantPush('Assistant')).toEqual({ status: 'failed', error: { errorKey: 'UnexpectedError' } });
    expect(mockKept.token).toBeNull();
    expect(isAssistantPushOn()).toBe(false);
  });

  it('asks once for two taps', async () => {
    mockPermission.mockResolvedValue('askable');

    const [first, second] = await Promise.all([turnOnAssistantPush('Assistant'), turnOnAssistantPush('Assistant')]);

    expect(first).toEqual({ status: 'on' });
    expect(second).toEqual({ status: 'on' });
    expect(mockAsk).toHaveBeenCalledTimes(1);
    expect(mockRegister).toHaveBeenCalledTimes(1);
  });

  it('does nothing on a build that cannot receive notifications', async () => {
    mockBuilt.mockReturnValue(false);

    expect(await turnOnAssistantPush('Assistant')).toEqual({ status: 'failed' });
    expect(mockPermission).not.toHaveBeenCalled();
    expect(mockToken).not.toHaveBeenCalled();
  });

  it('clears a leftover that is the token just registered again', async () => {
    mockKept.leftover = 'token-1';

    await turnOnAssistantPush('Assistant');

    // The row moved to this account, so nothing is left over to kill.
    expect(mockKept.leftover).toBeNull();
  });
});

describe('turning off', () => {
  beforeEach(async () => {
    await turnOnAssistantPush('Assistant');
    jest.clearAllMocks();
  });

  it('tells the server, kills the token and forgets it', async () => {
    await turnOffAssistantPush();

    expect(mockForget).toHaveBeenCalledWith('token-1');
    expect(mockDrop).toHaveBeenCalledTimes(1);
    expect(mockKept.token).toBeNull();
    expect(mockKept.leftover).toBeNull();
    expect(isAssistantPushOn()).toBe(false);
  });

  it('is off on the phone before the server has answered', async () => {
    let answer: (value: object) => void = () => {};
    mockForget.mockReturnValue(new Promise((resolve) => { answer = resolve; }));

    const done = turnOffAssistantPush();
    await flush();

    expect(isAssistantPushOn()).toBe(false);
    expect(mockKept.token).toBeNull();
    answer({});
    await done;
  });

  it('needs only one of the two to work', async () => {
    mockForget.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    await turnOffAssistantPush();

    // The server was not told, but the token is dead: its row goes at the next send.
    expect(mockKept.leftover).toBeNull();
  });

  it('keeps the token as a leftover when neither worked', async () => {
    mockForget.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });
    mockDrop.mockResolvedValue(false);

    await turnOffAssistantPush();

    expect(mockKept.token).toBeNull();
    expect(mockKept.leftover).toBe('token-1');
    expect(isAssistantPushOn()).toBe(false);
  });
});

describe('signing out', () => {
  it('takes the phone off the account', async () => {
    await turnOnAssistantPush('Assistant');

    await signOutAssistantPush();

    expect(mockForget).toHaveBeenCalledWith('token-1');
    expect(mockDrop).toHaveBeenCalled();
    expect(mockKept.token).toBeNull();
    expect(isAssistantPushOn()).toBe(false);
  });

  it('forgets the local token before it calls the server', async () => {
    await turnOnAssistantPush('Assistant');
    let keptDuringCall: string | null = 'unset';
    mockForget.mockImplementation(() => {
      keptDuringCall = mockKept.token;
      return Promise.resolve({ error: { errorKey: 'UnexpectedError' } });
    });

    await signOutAssistantPush();

    // A dead session answers 401, the HTTP client signs out again, and that second pass
    // must find nothing to do, or the two would chase each other.
    expect(keptDuringCall).toBeNull();
  });

  it('calls nobody when notifications were off', async () => {
    await signOutAssistantPush();

    expect(mockForget).not.toHaveBeenCalled();
    expect(mockDrop).not.toHaveBeenCalled();
  });

  it('leaves a leftover for an offline sign-out', async () => {
    await turnOnAssistantPush('Assistant');
    mockForget.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });
    mockDrop.mockResolvedValue(false);

    await signOutAssistantPush();

    expect(mockKept.leftover).toBe('token-1');
  });
});

describe('the renewal at start', () => {
  it('is off, and silent, with nothing remembered', async () => {
    await syncAssistantPush('Assistant');

    expect(isAssistantPushOn()).toBe(false);
    expect(mockToken).not.toHaveBeenCalled();
    expect(mockRegister).not.toHaveBeenCalled();
    expect(mockAsk).not.toHaveBeenCalled();
  });

  it('registers again so the server knows the phone is still here', async () => {
    mockKept.token = 'token-1';

    await syncAssistantPush('Assistente');

    expect(isAssistantPushOn()).toBe(true);
    expect(mockChannel).toHaveBeenCalledWith('Assistente');
    expect(mockRegister).toHaveBeenCalledWith('token-1', 'ANDROID');
    expect(mockForget).not.toHaveBeenCalled();
  });

  it('moves to the token Firebase replaced the old one with', async () => {
    mockKept.token = 'token-1';
    mockToken.mockResolvedValue('token-2');

    await syncAssistantPush('Assistant');

    expect(mockRegister).toHaveBeenCalledWith('token-2', 'ANDROID');
    expect(mockKept.token).toBe('token-2');
    expect(mockForget).toHaveBeenCalledWith('token-1');
  });

  it('stays on through a start with no token to be had', async () => {
    mockKept.token = 'token-1';
    mockToken.mockResolvedValue(null);

    await syncAssistantPush('Assistant');

    expect(isAssistantPushOn()).toBe(true);
    expect(mockKept.token).toBe('token-1');
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('keeps the old token when the server did not take the new one', async () => {
    mockKept.token = 'token-1';
    mockToken.mockResolvedValue('token-2');
    mockRegister.mockResolvedValue({ error: { errorKey: 'UnexpectedError' } });

    await syncAssistantPush('Assistant');

    expect(mockKept.token).toBe('token-1');
    expect(mockForget).not.toHaveBeenCalled();
  });

  it('switches off when the permission was taken away in the phone settings', async () => {
    mockKept.token = 'token-1';
    mockPermission.mockResolvedValue('blocked');

    await syncAssistantPush('Assistant');

    expect(isAssistantPushOn()).toBe(false);
    expect(mockKept.token).toBeNull();
    expect(mockForget).toHaveBeenCalledWith('token-1');
    expect(mockAsk).not.toHaveBeenCalled();
  });

  it('finishes a taking back that could not finish earlier', async () => {
    mockKept.leftover = 'token-old';

    await syncAssistantPush('Assistant');

    expect(mockDrop).toHaveBeenCalledTimes(1);
    expect(mockKept.leftover).toBeNull();
    // The row may belong to an account that already left, so the server is not asked.
    expect(mockForget).not.toHaveBeenCalled();
  });

  it('keeps the leftover for another start when the phone is still offline', async () => {
    mockKept.leftover = 'token-old';
    mockDrop.mockResolvedValue(false);

    await syncAssistantPush('Assistant');

    expect(mockKept.leftover).toBe('token-old');
  });

  it('does not kill a token the account is using', async () => {
    mockKept.token = 'token-1';
    mockKept.leftover = 'token-1';

    await syncAssistantPush('Assistant');

    expect(mockDrop).not.toHaveBeenCalled();
    expect(isAssistantPushOn()).toBe(true);
  });

  it('forgets a leftover Firebase already replaced, without touching the token in use', async () => {
    mockKept.token = 'token-1';
    mockKept.leftover = 'token-old';

    await syncAssistantPush('Assistant');

    expect(mockDrop).not.toHaveBeenCalled();
    expect(mockKept.leftover).toBeNull();
    expect(mockKept.token).toBe('token-1');
    expect(isAssistantPushOn()).toBe(true);
  });

  it('does nothing on a build that cannot receive notifications', async () => {
    mockBuilt.mockReturnValue(false);
    mockKept.token = 'token-1';

    await syncAssistantPush('Assistant');

    expect(isAssistantPushOn()).toBe(false);
    expect(mockPermission).not.toHaveBeenCalled();
    expect(mockRegister).not.toHaveBeenCalled();
  });
});

describe('a token replaced while the app runs', () => {
  it('is registered and the old one forgotten', async () => {
    mockKept.token = 'token-1';

    await renewAssistantPush('token-2');

    expect(mockRegister).toHaveBeenCalledWith('token-2', 'ANDROID');
    expect(mockKept.token).toBe('token-2');
    expect(mockForget).toHaveBeenCalledWith('token-1');
  });

  it('is ignored while notifications are off', async () => {
    await renewAssistantPush('token-2');

    expect(mockRegister).not.toHaveBeenCalled();
    expect(mockKept.token).toBeNull();
  });

  it('is ignored when it is the token already registered', async () => {
    mockKept.token = 'token-1';

    await renewAssistantPush('token-1');

    expect(mockRegister).not.toHaveBeenCalled();
  });
});
