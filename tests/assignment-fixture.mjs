export function assignment(v, event = v.authority, epoch = "epoch") {
  return {work:v.work, owner:v.owner, revision:v.revision, contextEpoch:epoch,
    evidence:"current-state-original", humanEvent:event,
    directions:[{id:event, source:"original-human-message", orderSource:"source-thread",
      sequence:2, work:v.work, kind:"AUTHORIZE", supersedes:null}],
    readback:{humanEvent:event, revision:v.revision, contextEpoch:epoch, evidence:"current-readback"},
    outcomes:[], obligations:[]};
}

export const dispositionFixture = () => { const r = {boundary:"task-disposition",work:"task",owner:"owner",revision:"revision",
  candidate:"candidate",plan:"plan",authority:"authority",ledger:"ledger",action:"execute",
  pause:"CLEARED",effects:"RECONCILED",authors:["worker"],maxAttempts:3,maxEscalations:1,attempts:[],
  budget:{unit:"tokens",limit:1000,spent:10,reserved:0,next:100,reviewReserve:100},
  next:{hypothesis:"changed",check:"check",reason:"facts",escalated:false},
  review:{required:true,triggers:["no-progress"],basis:"source",dispatch:"dispatch",
    verdict:{id:"verdict",reviewer:"reviewer",evidence:"originals",work:"task",revision:"revision",
      candidate:"candidate",plan:"plan",ledger:"ledger",decision:"CORRECT",gap:"missing dependency",check:"check"},
    application:{verdict:"verdict",owner:"owner",evidence:"applied"}}};
  r.assignment=assignment(r); return r; };
