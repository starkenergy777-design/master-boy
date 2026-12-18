// A viewer must never subscribe to push, alter the badge or read actual messages.
export const supportsStaffPush=()=>false;
export const staffChatOpenedFromPush=()=>false;
export const clearStaffChatLink=()=>{};
export const currentStaffPush=async()=>false;
export const staffPushStatus=async()=>({unread:false});
export const readStaffPushThrough=async()=>({unread:false});
export const reflectStaffBadge=async()=>{};
export const disableStaffPush=async()=>{};
export const enableStaffPush=async()=>{throw Error('DEMO_ONLY');};
