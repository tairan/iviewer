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

```vega
{"width":420,"height":220,"padding":5,"data":[{"name":"table","values":[{"stage":"Draft","days":3},{"stage":"Review","days":2},{"stage":"Publish","days":4}]}],"scales":[{"name":"x","type":"band","domain":{"data":"table","field":"stage"},"range":"width","padding":0.1},{"name":"y","type":"linear","domain":{"data":"table","field":"days"},"nice":true,"range":"height"}],"axes":[{"orient":"bottom","scale":"x"},{"orient":"left","scale":"y"}],"marks":[{"type":"rect","from":{"data":"table"},"encode":{"enter":{"x":{"scale":"x","field":"stage"},"width":{"scale":"x","band":1},"y":{"scale":"y","field":"days"},"y2":{"scale":"y","value":0},"fill":{"value":"#2f6f9f"}}}}]}
```

```xml
<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" parent="1" vertex="1" value="XML Review" style="rounded=1;"><mxGeometry x="20" y="20" width="110" height="44" as="geometry"/></mxCell></root></mxGraphModel>
```

```plantuml
@startuml
 title Submission sequence
 participant Author
 participant Editor
 Author -> Editor : Submit draft
 alt accepted
   Editor --> Author : Publish
 else changes needed
   Editor --> Author : Send comments
 end
 note right of Editor : Review locally
@enduml
```

```plantuml
@startuml
class Document {
  +title: String
  +publish()
}
class Review {
  +approved: Boolean
}
Document <|-- Review
@enduml
```

```puml
@startuml
start
:Prepare draft;
if (ready) then (yes)
  :Publish;
else (no)
  :Revise;
endif
stop
@enduml
```

```plantuml
@startuml
[*] --> Draft
Draft --> Published : approve
Published --> [*]
@enduml
```

```plantuml
@startmindmap
* Publication
** Draft
*** Review
** Release
@endmindmap
```

```echarts
{"title":{"text":"Publication stages"},"xAxis":{"type":"category","data":["Draft","Review","Publish"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[3,2,4]}]}
```

```svg
<svg width="360" height="120" viewBox="0 0 360 120" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="340" height="100" rx="12" fill="#dceeff" stroke="#2f6f9f"/><circle cx="65" cy="60" r="24" fill="#2f6f9f"/><text x="105" y="68" font-family="Arial" font-size="24">Offline SVG</text></svg>
```
