---
title: Data Analysis with pandas
part: Part V · Scientific Python in Practice
focus: ★★★ Core focus
time: 10 h
summary: Series and DataFrame and how they sit on NumPy; loading and inspecting data; selection with loc/iloc and boolean masks; copy-on-write; cleaning (missing values, dtypes, categoricals, strings, dates); split-apply-combine with groupby; merge, concat and reshaping; time series with resample and rolling; and writing fast pandas (vectorise, avoid iterrows, chunked reading, memory).
---

pandas is the standard tool for **tabular** data: experiment logs, measurement series, survey results, materials databases. It adds labelled axes, mixed column types, missing-data handling and a powerful group-by engine on top of NumPy arrays (Module 21).

:::note Versions
The examples work with pandas 2.x and 3.x. pandas 3 enables **copy-on-write** and a dedicated string dtype by default, so printed dtypes may read `str` instead of `object`. The in-browser runner downloads pandas on first use, which takes a few seconds.
:::

## 24.1 Series, DataFrame and the index

A **Series** is a 1-D array with an **index** (row labels). A **DataFrame** is a dict-like collection of Series that share one index, with one dtype per column. Columns are stored as NumPy (or Arrow) arrays, so vectorised operations run in C.

```python
import pandas as pd
import numpy as np

s = pd.Series([7.87, 8.91, 8.90], index=["Fe", "Ni", "Co"], name="density")
print(s, s["Ni"], s.values.dtype, sep="\n")

df = pd.DataFrame({
    "element": ["Fe", "Ni", "Co", "Cu"],
    "Z": [26, 28, 27, 29],
    "density": [7.87, 8.91, 8.90, 8.96],
    "magnetic": [True, True, True, False],
})
print(df)
print(df.dtypes)
print(df.shape, list(df.columns), df.index)
print(df["density"].mean(), (df["density"] * 1000).round(0).tolist())
```

:::quiz single
In a DataFrame, what does each column have?
- [ ] Its own index
- [x] A single dtype, with all columns sharing the DataFrame's row index
- [ ] A Python list of objects for every column
- [ ] The same dtype as every other column
> A DataFrame is column-oriented: each column is a typed array, and all columns share one index.
:::

## 24.2 Loading and inspecting data

```python
import io
import pandas as pd

csv = io.StringIO("""run,material,temperature_K,energy_eV,converged,date
1,Fe,300,-8.31,yes,2026-11-01
2,Fe,600,-8.12,yes,2026-11-02
3,Ni,300,-5.57,yes,2026-11-02
4,Ni,600,,no,2026-11-03
5,Co,300,-7.11,yes,2026-11-05
6,Co,600,-6.95,yes,2026-11-06
""")
df = pd.read_csv(csv, parse_dates=["date"])
print(df.head(3))
df.info()
print(df.describe())
print(df["material"].value_counts())
print(df.isna().sum())
```

`read_csv` has dozens of options: `sep`, `usecols`, `dtype`, `na_values`, `skiprows`, `comment`, `chunksize`, `parse_dates`. Other readers include `read_excel`, `read_json`, `read_parquet` (fast and typed, Module 27), `read_sql` (with sqlite3, Module 23) and `read_hdf`.

:::quiz multi
Which calls help you understand a new dataset quickly?
- [x] `df.info()`
- [x] `df.describe()`
- [x] `df.isna().sum()`
- [ ] `df.iterrows()`
> `iterrows` loops over rows one at a time, which is slow and not a summary. Use it rarely, if ever (§24.8).
:::

## 24.3 Selecting data: [], loc, iloc, masks

| Syntax | Selects by | Example |
|---|---|---|
| `df["col"]` / `df[["a", "b"]]` | column label(s) | `df["energy_eV"]` |
| `df.loc[rows, cols]` | **labels** (inclusive slices) | `df.loc[2:4, "material":"energy_eV"]` |
| `df.iloc[rows, cols]` | **integer positions** (exclusive slices) | `df.iloc[:3, [0, 2]]` |
| `df[mask]` / `df.loc[mask, cols]` | boolean Series | `df[df.converged == "yes"]` |
| `df.query("...")` | an expression string | `df.query("temperature_K > 300")` |

```python
import pandas as pd
df = pd.DataFrame({"material": ["Fe", "Fe", "Ni", "Ni", "Co"], "T": [300, 600, 300, 600, 300],
                   "E": [-8.31, -8.12, -5.57, None, -7.11]}, index=[10, 11, 12, 13, 14])
print(df.loc[11:13, ["material", "E"]])          # label slice: 11..13 INCLUSIVE
print(df.iloc[1:3])                              # position slice: 1..2
hot_fe = df[(df["material"] == "Fe") & (df["T"] > 300)]   # use & | ~ with parentheses, not and/or
print(hot_fe)
print(df.query("T == 300 and E < -6"))
print(df[df["material"].isin(["Ni", "Co"])]["E"].mean())
```

**Copy-on-write.** Modifying a selection never silently changes the original (default in pandas 3, opt-in in 2.x). To modify the original, assign through `.loc` on the original **in one step**:

```python
import pandas as pd
df = pd.DataFrame({"material": ["Fe", "Ni"], "E": [-8.3, -5.6]})
df.loc[df["material"] == "Ni", "E"] = -5.57      # correct: one .loc assignment on df itself
sub = df[df["E"] < -6]
sub = sub.assign(E_meV=sub["E"] * 1000)          # work on a selection by creating new objects
print(df, sub, sep="\n")
```

:::warn Chained assignment
`df[df.material == "Ni"]["E"] = -5.57` assigns into a **temporary** selection. It never modifies `df` (and older pandas warns with `SettingWithCopyWarning`). Always write `df.loc[mask, "E"] = value`.
:::

:::quiz single
With the default integer index 0..4, what does `df.loc[1:3]` return compared with `df.iloc[1:3]`?
- [x] `loc` returns rows 1, 2 and 3; `iloc` returns rows 1 and 2
- [ ] Both return rows 1 and 2
- [ ] Both return rows 1, 2 and 3
- [ ] `loc` raises an error for integers
> Label slices with `loc` include the end label. Positional slices with `iloc` follow Python's exclusive-end rule.
:::

:::quiz single
Why must you write `(df.a > 1) & (df.b < 2)` and not `df.a > 1 and df.b < 2`?
- [ ] `and` is slower
- [x] `and` asks for a single truth value of a whole Series, which is ambiguous and raises ValueError; `&` is element-wise, and the parentheses are needed because `&` binds tighter than `>`
- [ ] `&` is the only operator pandas supports
- [ ] There is no difference
> The same rule applies to NumPy boolean arrays.
:::

## 24.4 Cleaning: missing values, types, strings, categories, dates

```python
import pandas as pd
import numpy as np

raw = pd.DataFrame({
    "sample": [" A1", "a2 ", "A3", "A4", None],
    "phase": ["bcc", "fcc", "BCC", "fcc", "hcp"],
    "gap_eV": ["1.2", "n/a", "0.0", "2.5", "1.1"],
    "measured": ["2026-11-01", "2026-11-03", "bad", "2026-11-05", "2026-11-06"],
})
clean = (raw
         .dropna(subset=["sample"])                                   # drop rows missing an ID
         .assign(sample=lambda d: d["sample"].str.strip().str.upper(),
                 phase=lambda d: d["phase"].str.lower().astype("category"),
                 gap_eV=lambda d: pd.to_numeric(d["gap_eV"], errors="coerce"),          # "n/a" -> NaN
                 measured=lambda d: pd.to_datetime(d["measured"], errors="coerce")))   # "bad" -> NaT
print(clean)
print(clean.dtypes)
print("mean gap ignoring NaN:", clean["gap_eV"].mean())
print(clean["gap_eV"].fillna(clean["gap_eV"].median()).tolist())
print(clean["phase"].cat.categories.tolist(), clean["measured"].dt.day_name().tolist())
```

- NaN (or `pd.NA`/`NaT`) marks missing data. Reductions skip it by default (`skipna=True`).
- Use `pd.to_numeric(errors="coerce")` and `pd.to_datetime(errors="coerce")` to turn junk into missing values **explicitly**, then count them.
- A **categorical** stores repeated strings once, plus small integer codes. That saves a lot of memory and makes group-bys faster.
- **Method chaining** with `.assign(...)` produces readable, side-effect-free pipelines.

:::quiz multi
Which statements about missing data in pandas are true?
- [x] `df["x"].mean()` ignores NaN by default
- [x] `pd.to_numeric(s, errors="coerce")` turns unparseable strings into NaN
- [ ] `NaN == NaN` is True in pandas
- [x] `df.dropna(subset=["id"])` drops only rows whose `id` is missing
> NaN never equals anything, itself included (Module 2). Use `isna()` to test for it.
:::

## 24.5 Split–apply–combine with groupby

`groupby` **splits** the rows into groups by key, **applies** a function to each group, and **combines** the results.

```python
import pandas as pd
import numpy as np

rng = np.random.default_rng(0)
df = pd.DataFrame({
    "material": np.repeat(["Fe", "Ni", "Co"], 8),
    "method": np.tile(["PBE", "SCAN"], 12),
    "T": np.tile([300, 300, 600, 600], 6),
    "E": np.r_[rng.normal(-8.3, .05, 8), rng.normal(-5.6, .05, 8), rng.normal(-7.1, .05, 8)],
})
print(df.groupby("material")["E"].agg(["count", "mean", "std"]).round(3))
print(df.groupby(["material", "method"]).E.mean().unstack().round(3))        # a 2-D table
summary = df.groupby("material").agg(E_mean=("E", "mean"), E_min=("E", "min"), n=("E", "size"))
print(summary.round(3))
df["E_rel"] = df["E"] - df.groupby("material")["E"].transform("mean")        # same shape as df
print(df.head(4).round(3))
print(pd.pivot_table(df, values="E", index="material", columns="T", aggfunc="mean").round(3))
```

| Method | Returns | Use for |
|---|---|---|
| `.agg(...)` | one row per group | summaries |
| `.transform(...)` | same shape as the input | normalising within groups, filling per group |
| `.filter(fn)` | a subset of the original rows | keeping only the groups that pass a test |
| `.apply(fn)` | anything | flexible but slower; last resort |

:::quiz single
You want each measurement minus its own material's mean, as a new column. Which method fits?
- [ ] `groupby(...).agg("mean")`
- [x] `groupby(...).transform("mean")`, then subtract
- [ ] `groupby(...).filter(...)`
- [ ] `df.mean()`
> `transform` broadcasts each group's statistic back to the original rows, so it aligns with `df`.
:::

## 24.6 Combining tables: merge, concat, reshape

```python
import pandas as pd

runs = pd.DataFrame({"run": [1, 2, 3, 4], "material": ["Fe", "Ni", "Co", "Cu"], "E": [-8.3, -5.6, -7.1, -3.7]})
props = pd.DataFrame({"material": ["Fe", "Ni", "Co", "Zn"], "Z": [26, 28, 27, 30], "magnetic": [True, True, True, False]})
print(runs.merge(props, on="material", how="inner"))               # SQL-style join
print(runs.merge(props, on="material", how="left", indicator=True))   # keep all runs; show match status
batch2 = pd.DataFrame({"run": [5], "material": ["Fe"], "E": [-8.4]})
print(pd.concat([runs, batch2], ignore_index=True).tail(2))        # stack rows

wide = pd.DataFrame({"material": ["Fe", "Ni"], "E_300K": [-8.31, -5.57], "E_600K": [-8.12, -5.40]})
long = wide.melt(id_vars="material", var_name="condition", value_name="E")      # wide -> long ("tidy")
print(long)
print(long.pivot(index="material", columns="condition", values="E"))             # long -> wide
```

**Tidy data:** one row per observation and one column per variable. Most pandas, seaborn and statistics tools expect long (tidy) format. Use `melt` to get there.

:::quiz single
`runs.merge(props, on="material", how="left")` keeps…
- [x] every row of `runs`, with NaN where `props` has no match
- [ ] only the materials present in both tables
- [ ] every row of `props`
- [ ] every row of both tables
> left join = all of the left table. inner = the intersection. outer = the union. right = all of the right table.
:::

## 24.7 Time series: resample and rolling windows

```python
import pandas as pd
import numpy as np

idx = pd.date_range("2026-12-01", periods=96, freq="h", tz="UTC")       # 4 days, hourly
rng = np.random.default_rng(3)
temp = pd.Series(20 + 3 * np.sin(np.arange(96) * 2 * np.pi / 24) + rng.normal(0, 0.3, 96), index=idx, name="T_C")
print(temp.resample("D").agg(["mean", "min", "max"]).round(2))          # down-sample to daily
smooth = temp.rolling("6h").mean()                                       # time-based rolling window
print(smooth.iloc[[0, 5, 6, 30]].round(2))
print(temp.between_time("12:00", "14:00").groupby(lambda t: t.date()).mean().round(2))
print(temp.diff().abs().idxmax(), "largest hourly jump")
```

:::quiz single
What does `series.resample("D").mean()` do for an hourly time series?
- [x] Groups the observations into calendar days and averages each day
- [ ] Computes a 24-point rolling mean at every hour
- [ ] Interpolates to daily points
- [ ] Shifts the series by one day
> `resample` is a time-based group-by into bins. `rolling` produces a moving window at every original timestamp.
:::

## 24.8 Fast pandas

From slow to fast: **`iterrows` (worst) → `apply(axis=1)` → vectorised column operations → NumPy on `.to_numpy()` (fastest)**.

```python
import pandas as pd, numpy as np, time
n = 200_000
df = pd.DataFrame({"m": np.random.default_rng(0).random(n) + 1, "v": np.random.default_rng(1).random(n)})

def timed(label, fn):
    t = time.perf_counter(); out = fn(); print(f"{label:22} {time.perf_counter() - t:8.4f} s"); return out

a = timed("iterrows (20k rows)", lambda: [0.5 * r.m * r.v ** 2 for _, r in df.head(20_000).iterrows()])
b = timed("apply axis=1 (20k rows)", lambda: df.head(20_000).apply(lambda r: 0.5 * r.m * r.v ** 2, axis=1))
c = timed("vectorised (200k rows)", lambda: 0.5 * df["m"] * df["v"] ** 2)
print(np.allclose(a, c.head(20_000)), np.allclose(b, c.head(20_000)))

words = pd.Series(np.random.default_rng(2).choice(["bcc", "fcc", "hcp"], n))
print(f"object/str: {words.memory_usage(deep=True)/1e6:.1f} MB, category: {words.astype('category').memory_usage(deep=True)/1e6:.2f} MB")
```

For files too large for memory, use `pd.read_csv(path, chunksize=100_000)`, which returns an iterator of DataFrames: aggregate chunk by chunk (Module 12's streaming idea). For truly large or parallel workloads, look at Polars, DuckDB or Dask.

:::quiz multi
Which make pandas code faster or leaner?
- [x] Replacing `apply(axis=1)` with column arithmetic
- [x] Converting repeated strings to `category`
- [x] Reading huge files with `chunksize=` and aggregating incrementally
- [ ] Looping with `iterrows()` and appending to a DataFrame row by row
> Appending rows one at a time is O(n²). Collect the rows in a list and build the DataFrame once.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Best run per material
Write `best_per_material(df)`. `df` has the columns `material`, `run` and `E`. Return a DataFrame with one row per material, holding its `run` and `E` at the **minimum** energy, sorted by material, with a fresh 0..n−1 index. Use `groupby` + `idxmin` (no Python loops).
```python starter
import pandas as pd

def best_per_material(df):
    return df
```
```python solution
import pandas as pd

def best_per_material(df):
    idx = df.groupby("material")["E"].idxmin()
    return df.loc[idx, ["material", "run", "E"]].sort_values("material").reset_index(drop=True)
```
```python tests
import pandas as pd
df = pd.DataFrame({"material": ["Fe", "Ni", "Fe", "Ni", "Co"], "run": [1, 2, 3, 4, 5], "E": [-8.3, -5.5, -8.9, -5.9, -7.1]})
out = best_per_material(df)
assert list(out.columns) == ["material", "run", "E"]
assert out["material"].tolist() == ["Co", "Fe", "Ni"]
assert out["run"].tolist() == [5, 3, 4] and out["E"].tolist() == [-7.1, -8.9, -5.9]
assert out.index.tolist() == [0, 1, 2]
assert "for " not in __SOURCE__, "use groupby, not loops"
```
:::

:::exercise Clean a messy column
Write `clean_numeric(s)`. It takes a Series of strings such as `" 1.5 "`, `"2,5"` (decimal comma), `"n/a"`, `""` and `"3e-2"`, and returns a float Series: strip whitespace, replace a decimal comma with a point, and coerce the rest to NaN.
```python starter
import pandas as pd

def clean_numeric(s):
    return s.astype(float)
```
```python solution
import pandas as pd

def clean_numeric(s):
    return pd.to_numeric(s.astype(str).str.strip().str.replace(",", ".", regex=False), errors="coerce")
```
```python tests
import pandas as pd, numpy as np
out = clean_numeric(pd.Series([" 1.5 ", "2,5", "n/a", "", "3e-2"]))
assert out.dtype == float
assert out.iloc[0] == 1.5 and out.iloc[1] == 2.5 and abs(out.iloc[4] - 0.03) < 1e-12
assert np.isnan(out.iloc[2]) and np.isnan(out.iloc[3])
```
:::

## Module project: analysing a multi-lab measurement campaign

**Goal.** Three labs measured the band gap of the same five samples, each with its own quirks: Lab A reports eV, Lab B reports meV, and Lab C uses a decimal comma and sometimes writes "failed". (1) Load and harmonise the three tables. (2) Combine them into one tidy table. (3) Flag outliers per sample with a robust z-score (based on the median absolute deviation). (4) Produce a consensus table: the per-sample mean, the standard deviation and the number of valid measurements, excluding the outliers. (5) Report which lab disagrees most with the consensus.

:::answer Full solution with explanation
```python
import io
import numpy as np
import pandas as pd

lab_a = pd.read_csv(io.StringIO("sample,gap_eV\nS1,1.12\nS2,1.43\nS3,0.67\nS4,2.26\nS5,3.40\n"))
lab_b = pd.read_csv(io.StringIO("id,gap_meV\nS1,1118\nS2,1425\nS3,671\nS4,2250\nS5,3395\n"))
lab_c = pd.read_csv(io.StringIO("sample;gap\nS1;1,13\nS2;failed\nS3;0,95\nS4;2,27\nS5;3,41\n"), sep=";")

a = lab_a.assign(lab="A", gap=lab_a["gap_eV"])[["sample", "lab", "gap"]]
b = lab_b.rename(columns={"id": "sample"}).assign(lab="B", gap=lambda d: d["gap_meV"] / 1000)[["sample", "lab", "gap"]]
c = lab_c.assign(lab="C", gap=lambda d: pd.to_numeric(d["gap"].str.replace(",", "."), errors="coerce"))[["sample", "lab", "gap"]]
tidy = pd.concat([a, b, c], ignore_index=True)

print(tidy.pivot(index="sample", columns="lab", values="gap"))

def robust_z(x):
    med = x.median()
    mad = (x - med).abs().median()
    scale = 1.4826 * mad if mad > 0 else np.nan
    return (x - med) / scale

tidy["z"] = tidy.groupby("sample")["gap"].transform(robust_z)
tidy["outlier"] = tidy["z"].abs() > 3.5
print(tidy[tidy["outlier"]])

valid = tidy[tidy["gap"].notna() & ~tidy["outlier"]]
consensus = valid.groupby("sample")["gap"].agg(mean="mean", std="std", n="count").round(4)
print(consensus)

tidy = tidy.join(consensus["mean"], on="sample")
tidy["dev"] = (tidy["gap"] - tidy["mean"]).abs()
print("mean |deviation| by lab (eV):")
print(tidy.groupby("lab")["dev"].mean().round(4).sort_values(ascending=False))
```

- **L5–L7** Three raw tables, each in its own format. Lab C needs `sep=";"`, and its gap column is read as text because of the decimal comma and "failed".
- **L9** Lab A is already in eV. Select the common schema (sample, lab, gap).
- **L10** Lab B: rename `id` to `sample` and convert meV to eV. `assign` with a lambda refers to the renamed frame.
- **L11** Lab C: replace the decimal comma, then `to_numeric(errors="coerce")` turns "failed" into NaN explicitly.
- **L12** Stack into one **tidy** long table: one row per measurement (§24.6).
- **L14** Pivot back to wide format just to eyeball the data: S3 from lab C (0.95) is suspicious.
- **L16–L20** A robust z-score uses the median and the MAD (scaled by 1.4826 to match σ for Gaussian data), so a single outlier cannot mask itself the way it would with the mean and std. If the MAD is 0, the score is undefined (NaN), never ±∞.
- **L22–L23** Compute the score **within each sample** with `groupby().transform`, then flag |z| > 3.5, the common Iglewicz–Hoaglin threshold. It flags S3/C. With only three labs per sample the MAD is itself unstable (the honest S1/C value scores |z| ≈ 3.4, just under the cut), so treat this as a screening step to inspect, not an automatic verdict.
- **L26–L28** Keep the valid, non-outlier rows and aggregate them with named aggregations (mean, std, count).
- **L30–L33** Join each sample's consensus mean back onto the measurements, compute the absolute deviation, and average it per lab. Lab C disagrees most, driven by its outlier, even though that outlier was excluded from the consensus.
:::

## Challenge problems

**Challenge 1: Streaming aggregation of a "huge" CSV.** Compute the per-material mean energy from a CSV read in chunks of 1000 rows, never holding the whole file in memory, and verify it against the full in-memory result.

:::answer Solution
```python
import io
import numpy as np
import pandas as pd

rng = np.random.default_rng(0)
n = 10_000
full = pd.DataFrame({"material": rng.choice(["Fe", "Ni", "Co"], n), "E": rng.normal(-6, 1, n)})
text = full.to_csv(index=False)

sums, counts = pd.Series(dtype=float), pd.Series(dtype=float)
for chunk in pd.read_csv(io.StringIO(text), chunksize=1000):
    g = chunk.groupby("material")["E"]
    sums = sums.add(g.sum(), fill_value=0)
    counts = counts.add(g.count(), fill_value=0)
streamed = (sums / counts).sort_index()
print(streamed.round(6).tolist() == full.groupby("material")["E"].mean().sort_index().round(6).tolist())
```
- **L5–L8** Build a 10 000-row dataset and serialise it to CSV text (in a real case, this is a file on disk).
- **L10** Running per-group accumulators, which start empty.
- **L11** `chunksize=` turns `read_csv` into an iterator of DataFrames, so only 1000 rows are in memory at a time.
- **L12–L14** Per chunk, compute the group sums and counts and add them to the totals. `fill_value=0` handles materials missing from a chunk. Note that a mean of means would be **wrong**: you must carry the sums and counts.
- **L15–L16** The final means equal the in-memory result, so this prints `True`.
:::

**Challenge 2: Rank within groups.** For each material, add a column `rank` (1 = lowest energy), and keep only the top 2 runs per material, sorted by material and rank.

:::answer Solution
```python
import pandas as pd
df = pd.DataFrame({"material": ["Fe"] * 4 + ["Ni"] * 3, "run": range(7),
                   "E": [-8.1, -8.5, -8.3, -8.9, -5.2, -5.9, -5.5]})
df["rank"] = df.groupby("material")["E"].rank(method="first").astype(int)
top2 = df[df["rank"] <= 2].sort_values(["material", "rank"]).reset_index(drop=True)
print(top2)
```
- **L4** `groupby().rank()` ranks within each group. `method="first"` breaks ties by order of appearance, so the ranks are unique integers.
- **L5** Filter with a boolean mask, then sort by two keys. `reset_index(drop=True)` produces a clean 0..n−1 index.
- **L6** For Fe, runs 3 (−8.9) and 1 (−8.5) remain; for Ni, runs 5 (−5.9) and 6 (−5.5).
:::

**Challenge 3: An as-of join of measurements to calibrations.** Each measurement must use the **most recent calibration at or before** its timestamp. Use `pd.merge_asof`, and explain why an ordinary merge can't do this.

:::answer Solution
```python
import pandas as pd
meas = pd.DataFrame({"t": pd.to_datetime(["2026-12-01 10:00", "2026-12-01 13:30", "2026-12-02 09:00"]),
                     "raw": [1.00, 1.05, 0.98]})
cal = pd.DataFrame({"t": pd.to_datetime(["2026-12-01 08:00", "2026-12-01 12:00", "2026-12-02 08:30"]),
                    "factor": [1.10, 1.08, 1.12]})
out = pd.merge_asof(meas.sort_values("t"), cal.sort_values("t"), on="t", direction="backward")
out["corrected"] = (out["raw"] * out["factor"]).round(4)
print(out)
```
- **L2–L5** Two time-stamped tables whose timestamps never match exactly.
- **L6** `merge_asof` matches each left row to the **nearest earlier** right row (`direction="backward"`). Both inputs must be sorted on the key. An ordinary merge needs exactly equal keys, so it would find no matches at all.
- **L7** Apply the matched calibration factor. The 10:00 measurement uses the 08:00 calibration, 13:30 uses 12:00, and the next day's 09:00 uses 08:30.
:::
