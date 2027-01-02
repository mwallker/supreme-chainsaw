// WebRTC with copy-paste signalling: no server but public STUN. It has no room codes, so it is not one of the transports in rooms.js,
// and nothing offers it at present.
import { Emitter } from '../../util.js';
import { Channel } from '../channel.js';
import { after } from '../../platform/time.js';

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];

const encSdp = (d) => btoa(unescape(encodeURIComponent(JSON.stringify({ t: d.type, s: d.sdp }))));
const decSdp = (s) => { const o = JSON.parse(decodeURIComponent(escape(atob(s.trim())))); return { type: o.t, sdp: o.s }; };
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((res) => {
    const stop = after(5000, res);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { stop(); res(); } });
  });
}
function wrapDc(dc, pc) {
  const ch = new Channel((s) => dc.send(s), () => { dc.close(); pc.close(); });
  dc.onmessage = (ev) => ch.receive(ev.data);
  dc.onclose = () => ch.closed();
  pc.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(pc.connectionState)) ch.closed(); });
  return ch;
}
export class ManualHost extends Emitter {
  constructor() { super(); this.mode = 'manual'; }
  async start() {}
  /** Creates an invite: returns { code, accept(answerCode) } */
  async createInvite() {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const dc = pc.createDataChannel('game', { ordered: true });
    dc.onopen = () => this.emit('conn', wrapDc(dc, pc));
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    return { code: encSdp(pc.localDescription), accept: (ans) => pc.setRemoteDescription(decSdp(ans)) };
  }
  close() {}
}
/** Client side: takes the host's invite code, returns { code (reply), ready: Promise<Channel> } */
export async function manualAnswer(offerCode) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const ready = new Promise((res) => {
    pc.ondatachannel = (ev) => { const dc = ev.channel; dc.onopen = () => res(wrapDc(dc, pc)); };
  });
  await pc.setRemoteDescription(decSdp(offerCode));
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  return { code: encSdp(pc.localDescription), ready };
}
