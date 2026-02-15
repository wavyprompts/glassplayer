function initDebug() {
    const debugContainer = document.createElement('div');
    debugContainer.id = 'debug-console';
    debugContainer.style.cssText = 'position: fixed; bottom: 0; right: 0; width: 400px; height: 300px; background: rgba(0,0,0,0.8); color: lime; font-family: monospace; font-size: 12px; overflow-y: scroll; z-index: 9999; padding: 10px; pointer-events: none; border: 1px solid #333;';
    document.body.appendChild(debugContainer);

    const oldLog = console.log;
    const oldError = console.error;

    function appendLog(type, args) {
        const line = document.createElement('div');
        line.style.borderBottom = '1px solid rgba(255,255,255,0.1)';
        line.style.padding = '2px 0';
        if (type === 'error') line.style.color = '#ff5555';

        const text = args.map(a => {
            if (typeof a === 'object') return JSON.stringify(a);
            return String(a);
        }).join(' ');

        line.textContent = `[${type}] ${text}`;
        debugContainer.appendChild(line);
        debugContainer.scrollTop = debugContainer.scrollHeight;
    }

    console.log = function (...args) {
        oldLog.apply(console, args);
        appendLog('log', args);
    };

    console.error = function (...args) {
        oldError.apply(console, args);
        appendLog('error', args);
    };

    console.log('Debug Console Initialized');
}

initDebug();
