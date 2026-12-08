"""把教务处发布的“期末考试日程” Excel 转成按班级考试安排用的 JSON。

用法：
    python tools/import-class-exams.py <日程.xlsx> <输出.json> --semester 2026-2027-1

表里每一行是“一门课 × 一个上课班级”的考场和时间，各个工作表（本科、预科……）表头相同、
列顺序可能不同，按表头名取列。考试时间写成“1月4日9:00 - 11:00”“1月14日9：00-10：00”
这类文字，年份按学期补：8 月及以后算学年的前一年，1 至 7 月算后一年。

输出的行保留表里的原文（班级编号、班级名称、年级、培养层次、开课学院、考场），
时间换成 yyyy-MM-dd 和 HH:mm。服务端按班级编号、课程编号匹配每个学生的考试。
需要 openpyxl。
"""
import argparse
import json
import re
import sys
from pathlib import Path

import openpyxl

COLUMNS = ["courseCode", "courseName", "classCode", "className", "grade", "level", "department", "room", "date", "start", "end"]
HEADERS = {
    "courseCode": "课程编号",
    "courseName": "课程名称",
    "classCode": "上课班级编号",
    "className": "上课班级名称",
    "grade": "所在年级",
    "level": "培养层次",
    "department": "开课学院",
    "room": "考场",
    "time": "考试时间",
}
TIME_PATTERN = re.compile(r"^(\d{1,2})月(\d{1,2})日\s*(\d{1,2})[:：](\d{2})\s*[-－~～至]\s*(\d{1,2})[:：](\d{2})$")


def cell_text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return re.sub(r"\s+", " ", str(value)).strip()


def parse_time(text, first_year, second_year):
    match = TIME_PATTERN.match(text.replace(" ", ""))
    if not match:
        raise ValueError(f"读不出考试时间：{text!r}")
    month, day, h1, m1, h2, m2 = (int(part) for part in match.groups())
    year = first_year if month >= 8 else second_year
    start, end = f"{h1:02d}:{m1:02d}", f"{h2:02d}:{m2:02d}"
    if end <= start:
        raise ValueError(f"结束时间不晚于开始时间：{text!r}")
    return f"{year}-{month:02d}-{day:02d}", start, end


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("xlsx")
    parser.add_argument("out")
    parser.add_argument("--semester", required=True, help="学期，如 2026-2027-1")
    args = parser.parse_args()
    match = re.fullmatch(r"(\d{4})-(\d{4})-[12]", args.semester)
    if not match:
        sys.exit("学期格式应为 2026-2027-1")
    first_year, second_year = int(match.group(1)), int(match.group(2))

    book = openpyxl.load_workbook(args.xlsx, read_only=True, data_only=True)
    rows = []
    seen = set()
    for sheet in book.worksheets:
        values = list(sheet.iter_rows(values_only=True))
        if not values:
            continue
        header = [cell_text(value) for value in values[0]]
        missing = [label for label in HEADERS.values() if label not in header]
        if missing:
            sys.exit(f"工作表「{sheet.title}」缺少列：{'、'.join(missing)}")
        index = {key: header.index(label) for key, label in HEADERS.items()}
        for line, raw in enumerate(values[1:], start=2):
            cells = {key: cell_text(raw[col] if col < len(raw) else None) for key, col in index.items()}
            if not cells["courseName"]:
                continue
            for key in ("courseCode", "classCode", "className", "room", "time"):
                if not cells[key]:
                    sys.exit(f"工作表「{sheet.title}」第 {line} 行缺少{HEADERS[key]}")
            try:
                date, start, end = parse_time(cells["time"], first_year, second_year)
            except ValueError as error:
                sys.exit(f"工作表「{sheet.title}」第 {line} 行：{error}")
            row = [
                cells["courseCode"], cells["courseName"], cells["classCode"], cells["className"],
                cells["grade"], cells["level"], cells["department"], cells["room"], date, start, end,
            ]
            key = tuple(row)
            if key in seen:
                continue
            seen.add(key)
            rows.append(row)

    rows.sort(key=lambda row: (row[8], row[9], row[0], row[2]))
    out = {
        "source": Path(args.xlsx).name,
        "semester": args.semester,
        "columns": COLUMNS,
        "rows": rows,
    }
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as handle:
        handle.write("{\n")
        handle.write(f'  "source": {json.dumps(out["source"], ensure_ascii=False)},\n')
        handle.write(f'  "semester": {json.dumps(out["semester"])},\n')
        handle.write(f'  "columns": {json.dumps(COLUMNS)},\n')
        handle.write('  "rows": [\n')
        handle.write(",\n".join("    " + json.dumps(row, ensure_ascii=False) for row in rows))
        handle.write("\n  ]\n}\n")
    print(f"{len(rows)} 行 → {args.out}")


if __name__ == "__main__":
    main()
