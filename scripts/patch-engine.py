# Our changes to the engine. Each stops if the engine's code is no longer what it was written for.
import sys, os
folder = sys.argv[1]
def change(name, old, new):
    path = os.path.join(folder, name); text = open(path).read()
    if new in text: return
    assert text.count(old) == 1, "The engine changed; check " + name + ": " + old[:60]
    open(path, "w").write(text.replace(old, new))
NOTE = "/* changed 2026-12-25 */"
# When it is ahead of time, rest on a timer instead of waking itself without a break. That kept a processor core busy for nothing.
change("wdosbox-x.js", "if(Module.wakeUpAt!==undefined&&Date.now()<Module.wakeUpAt){postWakeUpMessage();return}",
       "if(Module.wakeUpAt!==undefined&&Date.now()<Module.wakeUpAt){" + NOTE + "setTimeout(postWakeUpMessage,Module.wakeUpAt-Date.now());return}")
# Take big files in pieces, straight into their final place, instead of joining and copying them.
change("wdosbox-x.js", "if(Module.files[file]===undefined){Module.files[file]=[]}",
       "if(Module.files[file]===undefined){" + NOTE + "Module.files[file]=chunk.size?Object.assign([new Uint8Array(chunk.size)],{at:0}):[]}")
change("wdosbox-x.js", 'Module.FS.writeFile(path+"/"+filename,body)}else{',
       'Module.FS.writeFile(path+"/"+filename,body,{canOwn:true})}else if(chunk.size){const all=Module.files[file];all[0].set(new Uint8Array(chunk.data),all.at);all.at+=chunk.data.byteLength}else{')
# A renamed file keeps its old date, so it would not be seen as changed and would be missing from the save. A renamed folder brings all its files along.
change("wdosbox-x.js", "new_dir.contents[new_name]=old_node;old_node.name=new_name;",
       "new_dir.contents[new_name]=old_node;old_node.name=new_name;" + NOTE + "const touch=n=>{n.mtime=n.ctime=Date.now();if(FS.isDir(n.mode))Object.values(n.contents).forEach(touch)};touch(old_node);")
change("emulators.js", 'void 0!==n.path?await t("file",n.path,n.contents)',
       'void 0!==n.stream?' + NOTE + '(await n.stream((e=>this.sendFullDataChunk({type:"file",name:n.path,size:n.size,data:e}))),await this.sendFullDataChunk({type:"file",name:n.path,data:null})):void 0!==n.path?await t("file",n.path,n.contents)')
# When the engine stops, say where. The page outside only sees the message, not the call stack.
change("wdosbox-x.js", "function initMessageSyncSleep(worker){Module.alive=true;",
       "function initMessageSyncSleep(worker){" + NOTE + 'if(worker)self.addEventListener("error",e=>Module.err("RuntimeError at "+(e.error?.stack??e.message)+" | sleep state "+Asyncify.state+", asleep "+!!Module.sync_wakeUp));Module.alive=true;')

# The engine pauses by unwinding its call stack, which only works in functions compiled for it. Some are not, such as the one that clears
# the DOS screen, and pausing inside them stopped the engine. So it looks at the stack first and waits a moment if one of them is on it.
import base64, re
def functions_that_cannot_pause(wasm):
    def number(i):
        value = shift = 0
        while True:
            byte = wasm[i]; i += 1; value |= (byte & 127) << shift; shift += 7
            if byte < 128: return value, i
    def limits(i):
        flag, i = number(i); i = number(i)[1]
        return number(i)[1] if flag & 1 else i
    i, imported, bodies = 8, 0, []
    while i < len(wasm):
        section = wasm[i]; size, i = number(i + 1); end = i + size
        if section == 2:
            count, i = number(i)
            for _ in range(count):
                for _ in range(2): length, i = number(i); i += length
                kind = wasm[i]; i += 1
                if kind == 0: imported += 1; i = number(i)[1]
                elif kind == 1: i = limits(i + 1)
                elif kind == 2: i = limits(i)
                elif kind == 3: i += 2
                else: raise SystemExit("The engine changed; unknown import")
        if section == 10:
            count, i = number(i)
            for _ in range(count): length, i = number(i); bodies.append((i, i + length)); i += length
        i = end
    # The start of a pause sets the state to 1; every function that supports pausing reads that state.
    start = set(re.findall(rb"\x00\x41\x01\x24([\x80-\xff]*[\x00-\x7f])\x20\x00\x24", wasm, re.S))
    assert len(start) == 1, "The engine changed; cannot tell how it pauses"
    state = b"\x23" + start.pop()
    bits = bytearray((imported + len(bodies)) // 8 + 1)
    for n, (a, b) in enumerate(bodies, imported):
        if wasm.find(state, a, b) < 0: bits[n >> 3] |= 1 << (n & 7)
    return base64.b64encode(bits).decode()
bits = functions_that_cannot_pause(open(os.path.join(folder, "wdosbox-x.wasm"), "rb").read())
change("wdosbox-x.js", "if(!nonSkippable&&now-Module.last_wakeup<24){return}",
       "if(!nonSkippable&&now-Module.last_wakeup<24){return}" + NOTE + "if(now===Module.cannotPauseAt)return;if(cannotPause()){Module.cannotPauseAt=now;return}")
change("wdosbox-x.js", "function syncSleep(ms,nonSkippable){",
       'const cannotPauseIn=Uint8Array.from(atob("' + bits + '"),c=>c.charCodeAt(0));Error.stackTraceLimit=1000;'
       + "function cannotPause(){for(const m of new Error().stack.matchAll(/wasm-function\\[(\\d+)\\]/g))if(cannotPauseIn[m[1]>>3]>>(m[1]&7)&1)return true;return false}"
       + "function syncSleep(ms,nonSkippable){")

# Freezing a game: the engine writes its state to /save, so that folder is linked to one the page can read. It answers a request later and says
# nothing about it, so a file named "done" appears when it has closed the state after writing it (freezing) or reading it (going on).
change("wdosbox-x.js", 'case"wc-trigger-event":{',
       'case"wc-trigger-event":{' + NOTE + 'if(message.event==="hand_savestate"||message.event==="hand_loadstate"){const F=Module.FS,at="/home/web_user/.jsdos/state";if(!Module.stateLinked){Module.stateLinked=true;F.mkdirTree(at);F.symlink(at,"/save");'
       + 'const close=F.close;F.close=s=>{const end=Module.stateEvent&&s.node?.name==="1.sav"&&s.position>0&&(s.flags&3)===(Module.stateEvent==="hand_savestate"?1:0);const r=close.call(F,s);if(end){Module.stateEvent=null;F.writeFile(at+"/done","1")}return r}}'
       + 'Module.stateEvent=message.event}')
