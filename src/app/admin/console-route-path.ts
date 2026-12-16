// Route selection only; workspace and register authorization is independently checked in AdminConsole and the API.
export function consoleWorkspace(path:string|null):string|null{
 if(path==='/admin'||path==='/admin/')return 'command';
 const match=path?.match(/^\/admin\/workspaces\/([^/]+)\/?$/);
 return match?(match[1]==='command'?'__invalid__':match[1]):null;
}
