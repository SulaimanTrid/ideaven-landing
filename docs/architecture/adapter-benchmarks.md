# Performance Benchmarks: Canonical IR Adapters

## Test Environment
- Node.js 24.x
- TypeScript compiled with tsx
- Models generated programmatically with varying complexity

## Test Models

| Size | Screens | Components | Blocks | JSON Size |
|------|---------|------------|--------|-----------|
| Small | 1 | 5 | 65 | 9 KB |
| Medium | 3 | 45 | 1,140 | 141 KB |
| Large | 5 | 150 | 4,725 | 580 KB |

## Results

### Blockly → IR Conversion
| Size | Iterations | Total Time | Per Iteration |
|------|------------|------------|---------------|
| Small | 100 | 52 ms | **0.52 ms** |
| Medium | 10 | 1,722 ms | **172 ms** |
| Large | 1 | 3,578 ms | **3,578 ms** |

### IR → Blockly Conversion
| Size | Iterations | Total Time | Per Iteration |
|------|------------|------------|---------------|
| Small | 100 | 11 ms | **0.11 ms** |
| Medium | 10 | 2 ms | **0.20 ms** |
| Large | 1 | 0.3 ms | **0.29 ms** |

### Graph Building
| Size | Iterations | Total Time | Per Iteration |
|------|------------|------------|---------------|
| Small | 100 | 11 ms | **0.11 ms** |
| Medium | 10 | 18 ms | **1.75 ms** |
| Large | 1 | 6 ms | **6.07 ms** |

### Graph Queries (10,000 queries)
| Size | Total Time | Per Query |
|------|------------|-----------|
| Small | 1.3 ms | **0.00013 ms** |
| Medium | 2.9 ms | **0.00029 ms** |
| Large | 0.9 ms | **0.00009 ms** |

## Analysis

### Strengths
- **IR → Blockly** conversion is extremely fast (< 1ms even for large models)
- **Graph building** scales well (6ms for 5 screens, 150 components, 4725 blocks)
- **Graph queries** are nearly instantaneous (< 1μs per query) thanks to pre-built indexes
- **Graph query performance is size-independent** - O(1) lookup via indexes

### Areas for Optimization
- **Blockly → IR** conversion is slow for large models (3.6s for 4,725 blocks)
  - Primary bottleneck: block traversal and type mapping
  - Opportunity: memoize block type lookups, batch diagnostics, parallelize independent block conversions
  - Consider: streaming/lazy conversion for very large workspaces

### Real-World Context
- Typical projects: 1-5 screens, 20-100 components, 100-500 blocks
- Expected conversion time: **5-50ms** (well within interactive limits)
- Graph operations: **< 5ms** build, **< 1μs** queries

## Recommendations

1. **For Blockly → IR**: Add caching for repeated conversions of same workspace
2. **For large workspaces**: Consider incremental conversion (only changed blocks)
3. **Graph layer**: Current performance is excellent - no changes needed
4. **Monitor**: Add performance regression tests in CI

## Running Benchmarks

```bash
# From project root
npx tsx scripts/bench-adapters.mjs
```

Note: First run includes TypeScript compilation overhead. Subsequent runs are faster.