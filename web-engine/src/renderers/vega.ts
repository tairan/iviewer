import { View, parse, loader } from 'vega';
import { compile } from 'vega-lite';
import { expressionInterpreter } from 'vega-interpreter';
export async function render(source: string, dark: boolean, type: string) {
  const input = JSON.parse(source);
  const spec = type === 'vega-lite' ? compile(input).spec : input;
  const offline = loader();
  offline.load = offline.sanitize = async () => {
    throw Error('Chart resources must be embedded');
  };
  const ink = dark ? '#e6edf3' : '#24292f';
  const runtime = parse(
    spec,
    {
      background: dark ? '#1e232c' : '#ffffff',
      axis: { labelColor: ink, titleColor: ink },
      legend: { labelColor: ink, titleColor: ink },
      title: { color: ink },
    },
    { ast: true },
  );
  const view = new View(runtime, { renderer: 'svg', loader: offline, expr: expressionInterpreter });
  try {
    return await view.toSVG();
  } finally {
    view.finalize();
  }
}
