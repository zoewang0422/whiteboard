// The only outside services this page uses. All of them are free, and all of them can be replaced here.

// Meeting points (public MQTT servers): they pass on the sealed letters with which two devices find each other.
// One that answers is enough. They are offered for trying things out and promise nothing, so there are three.
export const MEET = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://iot.coreflux.cloud:443/mqtt',                                         // for networks that only open port 443
];

// STUN servers tell a device its own public address. If a network never lets devices talk directly, a TURN server can be
// added to this list: { urls: 'turn:example.org:3478', username: '…', credential: '…' }
export const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];

// Stroke order of characters that are not in dict/strokes.txt, and mainland stroke order.
export const MORE_STROKES = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/';

// Readings of words that are not in dict/words.txt, and mainland readings.
export const PINYIN = { src: 'https://cdn.jsdelivr.net/npm/pinyin-pro@3.29.5/dist/index.js', integrity: 'sha384-xVOc29fEvSd2kiehn/G68i0AUsGb67RS3xxFcicOrdV+aizdO11IQHvq0VEMprf/' };
