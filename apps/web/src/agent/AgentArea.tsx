import './agent.css';
import { App } from 'antd';
import { Outlet } from 'react-router';

/** Gives the agent's pages Ant Design's messages, through `App.useApp()`. */
export function AgentArea() {
  return (
    <App>
      <Outlet />
    </App>
  );
}
