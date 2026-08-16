// Tool definitions for Gemini Live API function calling

export const END_CALL_TOOL_NAME = 'endCall';
export const SAVE_CALLER_NAME_TOOL_NAME = 'saveCallerName';
export const TRANSFER_CALL_TOOL_NAME = 'transferCall';

// Gemini function declarations
export const functionDeclarations = [
  {
    name: 'getDateTool',
    description: 'Get information about the current date',
  },
  {
    name: 'getTimeTool',
    description: 'Get information about the current time',
  },
  {
    name: END_CALL_TOOL_NAME,
    description: 'End and hang up the current phone call. Call this after your final goodbye.',
  },
  {
    name: SAVE_CALLER_NAME_TOOL_NAME,
    description: "Save the caller's name once they have clearly stated it. Do NOT call with greetings.",
    parameters: {
      type: 'object',
      properties: {
        callerName: {
          type: 'string',
          description: "The caller's name as they stated it",
        },
      },
      required: ['callerName'],
    },
  },
  {
    name: TRANSFER_CALL_TOOL_NAME,
    description: "Transfer the current call to a human agent when the caller asks to speak to a real person.",
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description: "Brief reason for the transfer",
        },
      },
      required: ['reason'],
    },
  },
];

function getDate() {
  const date = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const istDate = new Date(date);
  return {
    date: istDate.toISOString().split('T')[0],
    year: istDate.getFullYear(),
    month: istDate.getMonth() + 1,
    day: istDate.getDate(),
    dayOfWeek: istDate.toLocaleString('en-US', { weekday: 'long' }).toUpperCase(),
    timezone: 'IST',
  };
}

function getTime() {
  const istTime = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  return {
    timezone: 'IST',
    formattedTime: new Date(istTime).toLocaleTimeString('en-US', {
      hour12: true, hour: '2-digit', minute: '2-digit',
    }),
  };
}

function endCall() {
  return { status: 'hangup_requested', message: 'Call termination initiated' };
}

function saveCallerName(args: { callerName: string }) {
  return { status: 'name_saved', callerName: args.callerName };
}

function transferCall(args: { reason: string }) {
  return { status: 'transfer_requested', reason: args.reason, message: 'Call transfer initiated' };
}

const toolHandlers: Record<string, Function> = {
  getDateTool: getDate,
  getTimeTool: getTime,
  endCall: endCall,
  saveCallerName: saveCallerName,
  transferCall: transferCall,
};

export function processToolCall(toolName: string, args: Record<string, any>): object {
  const handler = toolHandlers[toolName];
  if (handler) return handler(args);
  return { message: 'Tool not supported', success: false };
}
