# Local publishing pipeline

```mermaid
flowchart LR
    Draft --> Review --> Publish
```

```mermaid
sequenceDiagram
    Author->>Editor: Submit draft
    Editor-->>Author: Send comments
```

```mermaid
gantt
    title Production schedule
    dateFormat YYYY-MM-DD
    section Editorial
    Review :r, 2025-01-06, 2d
    Publish :after r, 1d
```

```vega-lite
{"data":{"values":[{"stage":"Draft","days":3},{"stage":"Review","days":2}]},"mark":"bar","encoding":{"x":{"field":"stage","type":"nominal"},"y":{"field":"days","type":"quantitative"}}}
```

```dot
digraph Publishing { rankdir=LR; Draft -> Review -> Publish; }
```

```graphviz
graph Roles { Author -- Editor; }
```

```drawio
<mxfile><diagram name="Publishing"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" parent="1" vertex="1" value="Review" style="rounded=1;"><mxGeometry x="20" y="20" width="90" height="40" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>
```

```canvas
{"nodes":[{"id":"draft","type":"text","text":"Draft","x":0,"y":0,"width":120,"height":60},{"id":"review","type":"text","text":"Review","x":180,"y":0,"width":120,"height":60}],"edges":[{"id":"next","fromNode":"draft","fromSide":"right","toNode":"review","toSide":"left"}]}
```

```infographic
infographic list-row-simple-horizontal-arrow
data
  title Publication stages
  lists
    - label Draft
      desc Prepare text
    - label Review
      desc Check references
    - label Publish
      desc Deliver report
```
