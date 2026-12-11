
loadSave();
renderHome();
// Send any results that could not reach the server last time.
if(loadScoreQueue().length)flushScoreQueue();
