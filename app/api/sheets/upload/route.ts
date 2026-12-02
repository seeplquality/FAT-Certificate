import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth } from "@/lib/auth";
import { mapHeaderColumns, parseSheetMatrix } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(["ADMIN", "ENGINEER"]);
  if ("error" in auth) return auth.error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select an Excel (.xlsx / .xls) or CSV file." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Excel file must be between 1 byte and 10 MB." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(Buffer.from(arrayBuffer), {
      type: "buffer",
      raw: false,
    });

    if (!workbook.SheetNames.length) {
      return NextResponse.json(
        { error: "The uploaded workbook contains no worksheets." },
        { status: 400 }
      );
    }

    // Pick first worksheet whose top rows contain a Work Order or Panel header
    let chosenName = workbook.SheetNames[0];
    let chosenRows: string[][] = [];

    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: false,
        defval: "",
      });
      const strMatrix = matrix.map((r) =>
        (Array.isArray(r) ? r : []).map((cell) => String(cell ?? ""))
      );
      if (
        strMatrix.slice(0, 10).some((row) => {
          const m = mapHeaderColumns(row);
          return m.woIdx >= 0 || m.panelIdx >= 0;
        })
      ) {
        chosenName = name;
        chosenRows = strMatrix;
        break;
      }
      if (!chosenRows.length) {
        chosenRows = strMatrix;
      }
    }

    const result = parseSheetMatrix(chosenRows, {
      source: "EXCEL_UPLOAD",
      spreadsheetId: file.name,
      worksheetTitle: chosenName,
      worksheetGid: "uploaded",
    });

    if (result.totalWorkOrders === 0) {
      return NextResponse.json(
        {
          error:
            "No Work Order rows could be parsed from the uploaded file. Check that headers include WO:NO, PROJECT, PANEL NAME, and QUANTITY.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to parse uploaded Excel file.",
      },
      { status: 400 }
    );
  }
}
