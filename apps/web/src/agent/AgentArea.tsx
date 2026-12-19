import './agent.css';
import { App } from 'antd';
import { Outlet } from 'react-router';

/** Gives the agent's pages Ant Design's messages, through `App.useApp()`. */
export function AgentArea() {
  return (
    // One at a time: confirming quickly would otherwise stack them over the page.
    <App message={{ maxCount: 1 }}>
      <Outlet />
    </App>
  );
}
