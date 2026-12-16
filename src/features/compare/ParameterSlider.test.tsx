import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { message } from 'antd';
import { createAttackExample } from '@/core/model/attackExample';
import { evaluateProject } from '@/core/eval/projectEval';
import { useProjectStore } from '@/stores/projectStore';
import ParameterSlider from './ParameterSlider';

function setup(name = '攻击力', readOnly = false) {
  const project = createAttackExample();
  const input = Object.values(project.nodes).find(node => node.name === name)!.id;
  useProjectStore.getState().setReadOnly(readOnly);
  useProjectStore.getState().loadProject(project);
  function Preview() {
    const [x, setX] = useState<number>();
    return <ParameterSlider project={project} input={input} points={[0, 2, 15, 16, 17]} x={x} onChange={setX}/>;
  }
  render(<Preview/>);
  return () => evaluateProject(useProjectStore.getState().project).values[input];
}

describe('试算滑块', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useProjectStore.getState().setReadOnly(false);
  });
  it('drags and resets without writing, then commits only one undoable change', () => {
    const value = setup();
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, {target:{value:'3'}});
    expect(slider).toHaveAttribute('aria-valuetext', '16');
    fireEvent.keyDown(slider,{key:'Escape'});
    expect(slider).toHaveAttribute('aria-valuetext', '15');
    fireEvent.change(slider, {target:{value:'3'}});
    fireEvent.change(slider, {target:{value:'4'}});
    expect(value()).toBe(15);
    expect(useProjectStore.getState().undoStack).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', {name:'应用试算值'}));
    expect(value()).toBe(17);
    expect(useProjectStore.getState().undoStack).toHaveLength(1);
    useProjectStore.getState().undo();
    expect(value()).toBe(15);
  });
  it('keeps a new downstream error out of the saved project', () => {
    const warn = vi.spyOn(message,'error').mockImplementation(() => undefined as never);
    const value = setup('普攻消耗');
    fireEvent.change(screen.getByRole('slider'), {target:{value:'0'}});
    fireEvent.click(screen.getByRole('button', {name:'应用试算值'}));
    expect(warn).toHaveBeenCalled();
    expect(value()).toBe(2);
    expect(useProjectStore.getState().undoStack).toHaveLength(0);
  });
  it('allows read-only preview without an apply action', () => {
    const value = setup('攻击力', true);
    fireEvent.change(screen.getByRole('slider'), {target:{value:'4'}});
    expect(screen.queryByRole('button', {name:'应用试算值'})).toBeNull();
    expect(value()).toBe(15);
  });
  it('does not expose a slider on formulas', () => {
    setup('回合伤害');
    expect(screen.queryByRole('slider')).toBeNull();
  });
});
