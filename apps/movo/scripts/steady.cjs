// Loaded by scripts/metro.sh. When Android closes the app hard, the open connection breaks, and Expo's server would stop because nobody listens for that error.
// Expo has a listener of its own that throws every error again, so this one keeps it from all of them.
const emit = process.emit;
process.emit = function (name, e, ...rest) { return name === 'uncaughtException' && e && (e.code === 'ECONNRESET' || e.code === 'EPIPE') ? true : emit.call(this, name, e, ...rest); };
