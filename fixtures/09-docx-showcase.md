# 出版报告 · Publication report

## 交付范围 / Deliverables

审阅版保留中文标点、English emphasis、**粗体**与 *italics*。

| 阶段 Stage | 负责人 Owner | 天数 Days |
| :--- | :---: | ---: |
| 起草 Draft | 林 | 3 |
| 审阅 Review | Alice | 2 |

### 计算 / Calculation

```typescript
const days = [3, 2].reduce((total, stage) => total + stage, 0);
```

单位成本为 $\frac{p}{q}$。

$$
M=\begin{pmatrix}1&2\\3&4\end{pmatrix},\qquad I=\int_0^1 x^2\,dx
$$

## 流程 / Workflow

```mermaid
flowchart LR
    Draft --> Review --> Publish
```

```vega-lite
{"data":{"values":[{"stage":"Draft","days":3},{"stage":"Review","days":2}]},"mark":"bar","encoding":{"x":{"field":"stage","type":"nominal"},"y":{"field":"days","type":"quantitative"}}}
```

![架构 / Architecture](04-local-assets/images/arch.png)

From the `fixtures/08-edge-cases/` directory the same asset is `../04-local-assets/images/arch.png`.
