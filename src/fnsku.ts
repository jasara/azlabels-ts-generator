/**
 * FNSKU / divider label ZPL builder.
 *
 * Faithful line-for-line port of the reference implementation, guarded by the
 * shared conformance corpus.
 */

import { LABEL_HOME, ZplManager, type Density } from "./zplManager";

const SMALL_TITLE_FONT_SIZE = 20;

export type LabelType = "fnsku" | "divider";

/**
 * Language-neutral label shape — matches the `labels[]` entries in the
 * conformance fixtures (snake_case on purpose so fixtures feed straight in).
 * `msku` is carried for parity with the PHP data objects but is unused here.
 */
export interface LabelInput {
  type?: LabelType;
  count?: number;
  barcode_value: string;
  title: string;
  condition: string | null;
  msku?: string | null;
  expiration_date?: string | null;
}

export class FNSKU {
  private readonly zpl: ZplManager;
  private readonly leftMargin: number;
  private readonly topMargin: number;

  constructor(
    private readonly labels: LabelInput[],
    size: string,
    density: Density = null,
  ) {
    this.zpl = new ZplManager(size, density);
    this.leftMargin = Math.round(0.03 * this.zpl.dotWidth);
    this.topMargin = Math.round(0.05 * this.zpl.dotHeight);
  }

  handle(): string {
    for (const label of this.labels) {
      const isDivider = label.type === "divider";
      // DividerLabel always renders once (PHP fixes count at 1).
      const count = isDivider ? 1 : label.count ?? 1;

      for (let i = 0; i < count; i++) {
        if (isDivider) {
          this.createDividerLabel(
            label.barcode_value,
            label.title,
            label.condition,
            label.expiration_date ?? null,
          );
        } else {
          this.createFnskuLabel(
            label.barcode_value,
            label.title,
            label.condition,
            label.expiration_date ?? null,
          );
        }
      }
    }

    return this.zpl.zpl;
  }

  private createFnskuLabel(
    fnsku: string,
    title: string,
    condition: string | null,
    expirationDate: string | null,
  ): void {
    this.zpl.start();

    const quietZone = this.zpl.getDots(0.0625);
    const barcodeY = this.topMargin + quietZone; // Quiet zone above the barcode

    // Barcode.
    this.zpl.append(this.barcodeWidthCommand());
    this.zpl.append(
      "^FO" + this.zpl.centerXPos(this.barcodeWidth()) + "," + barcodeY,
    );
    this.zpl.append("^BCN," + this.zpl.getDots(0.3) + ",N");
    this.zpl.append("^FD" + fnsku + "^FS");

    this.zpl.currentY = barcodeY + this.zpl.getDots(0.3) + quietZone;

    // FNSKU text under barcode.
    this.zpl.append("^CF0," + this.zpl.getFontSize("fnsku"));
    this.zpl.append(
      "^FO" +
        this.zpl.centerXPos(
          this.zpl.measureText(fnsku, this.zpl.getFontSize("fnsku")),
        ) +
        "," +
        this.zpl.currentY,
    );
    this.zpl.append("^FD" + fnsku + "^FS");

    this.zpl.currentY += this.zpl.getDots(0.12);

    let conditionFontSize = this.zpl.getFontSize("condition");

    if (!expirationDate) {
      // Product title as a text box, with the condition in the same size so that both fit on the label.
      const titleFontSize = this.titleFontSize();
      conditionFontSize = titleFontSize;
      const textboxHeight = this.titleBoxHeight(title, titleFontSize);
      this.zpl.append("^CF0," + titleFontSize);
      this.zpl.append("^FO" + this.leftMargin + "," + this.zpl.currentY);
      this.zpl.append(
        "^TBN," + this.zpl.getDots(0.9, "width") + "," + textboxHeight,
      );
      this.zpl.append("^FD" + title + "^FS");

      this.zpl.currentY += textboxHeight + this.zpl.getDots(0.02);
    } else {
      // Single-line title (leaves room for the expiration block).
      this.zpl.append("^CF0," + this.zpl.getFontSize("title"));
      this.zpl.append("^FO" + this.leftMargin + "," + this.zpl.currentY);
      this.zpl.append("^FD" + title + "^FS");

      this.zpl.currentY += this.zpl.getDots(0.07);
    }

    // Condition.
    this.zpl.append("^CF0," + conditionFontSize);
    this.zpl.append("^FO" + this.leftMargin + "," + this.zpl.currentY);
    this.zpl.append("^FD" + condition + "^FS");

    if (expirationDate) {
      this.zpl.currentY += this.zpl.getDots(0.1);

      // "EXP DATE:" label.
      this.zpl.append("^CF0," + this.zpl.getFontSize("expiration-date-label"));
      this.zpl.append("^FO" + this.leftMargin + "," + this.zpl.currentY);
      this.zpl.append("^FDEXP DATE:^FS");

      // The date itself, offset to the right.
      this.zpl.append("^CF0," + this.zpl.getFontSize("expiration-date"));
      this.zpl.append(
        "^FO" +
          (this.leftMargin + this.zpl.getDots(0.3, "width")) +
          "," +
          this.zpl.currentY,
      );
      this.zpl.append("^FD" + expirationDate + "^FS");
    }

    this.zpl.finish();
  }

  /** The normal title size, or a smaller one on labels too short for two lines of it. */
  private titleFontSize(): number {
    const fontSize = this.zpl.getFontSize("title");

    return this.titleLinesThatFit(fontSize) >= 2 ? fontSize : SMALL_TITLE_FONT_SIZE;
  }

  /** Lines of title that fit between the current position and the condition line at the bottom of the label. */
  private titleLinesThatFit(fontSize: number): number {
    const conditionHeight = fontSize + this.zpl.getDots(0.02);
    const bottomMargin = this.zpl.getDots(0.02);
    const availableHeight =
      this.zpl.dotHeight - LABEL_HOME - this.zpl.currentY - conditionHeight - bottomMargin;

    let lines = 1;
    while (this.titleLinesHeight(lines + 1, fontSize) <= availableHeight) {
      lines++;
    }

    return lines;
  }

  /** Printers advance up to 1.25x the font size per text box line, and slice any line the box only partly covers. */
  private titleLinesHeight(lines: number, fontSize: number): number {
    return fontSize + Math.floor((lines - 1) * fontSize * 1.25);
  }

  private titleBoxHeight(title: string, fontSize: number): number {
    const wantedLines = Math.ceil(this.zpl.textboxHeight(title) / (fontSize * 1.25));

    return this.titleLinesHeight(
      Math.min(wantedLines, this.titleLinesThatFit(fontSize)),
      fontSize,
    );
  }

  private createDividerLabel(
    fnsku: string,
    title: string,
    condition: string | null,
    expirationDate: string | null,
  ): void {
    this.zpl.start();

    const labelWidth = this.zpl.dotWidth - 2 * this.leftMargin;

    // Top border line.
    this.zpl.append("^FO" + this.leftMargin + "," + this.topMargin);
    this.zpl.append("^GB" + labelWidth + ",3,3,B,0^FS");

    this.zpl.currentY = this.topMargin + this.zpl.getDots(0.1);

    // Large centered FNSKU.
    const fnskuFontSize = this.zpl.getFontSize("fnsku") * 2;
    this.zpl.append("^CF0," + fnskuFontSize);
    this.zpl.append(
      "^FO" +
        this.zpl.centerXPos(this.zpl.measureText(fnsku, fnskuFontSize)) +
        "," +
        this.zpl.currentY,
    );
    this.zpl.append("^FD" + fnsku + "^FS");

    this.zpl.currentY += this.zpl.getDots(0.25);

    const smallFontSize = this.zpl.getFontSize("condition") * 0.8;

    // Condition.
    if (condition) {
      this.zpl.append("^CF0," + smallFontSize);
      this.zpl.append("^FO" + this.leftMargin + "," + this.zpl.currentY);
      this.zpl.append("^FDCondition: " + condition + "^FS");
      this.zpl.currentY += this.zpl.getDots(0.07);
    }

    // Expiration date.
    if (expirationDate) {
      this.zpl.append("^CF0," + smallFontSize);
      this.zpl.append("^FO" + this.leftMargin + "," + this.zpl.currentY);
      this.zpl.append("^FDEXP DATE: " + expirationDate + "^FS");
      this.zpl.currentY += this.zpl.getDots(0.07);
    }

    const textboxHeight = this.zpl.textboxHeight(title) - 5;
    this.zpl.append("^CF0," + smallFontSize);
    this.zpl.append("^FO" + this.leftMargin + "," + this.zpl.currentY);
    this.zpl.append(
      "^TBN," + this.zpl.getDots(0.9, "width") + "," + textboxHeight,
    );
    this.zpl.append("^FDTitle: " + title + "^FS");
    this.zpl.currentY += textboxHeight + this.zpl.getDots(0.02);

    // Bottom border line, clamped inside the label.
    const minBottomMargin = this.zpl.getDots(0.1);
    let bottomLineY: number;
    if (this.zpl.currentY + minBottomMargin > this.zpl.dotHeight - minBottomMargin) {
      bottomLineY = this.zpl.dotHeight - minBottomMargin;
    } else {
      bottomLineY = this.zpl.currentY + minBottomMargin;
    }

    this.zpl.append("^FO" + this.leftMargin + "," + bottomLineY);
    this.zpl.append("^GB" + labelWidth + ",3,3,B,0^FS");

    this.zpl.finish();
  }

  private barcodeWidthCommand(): string {
    if (this.zpl.dotWidth > 650) return "^BY" + 4;
    if (this.zpl.dotWidth > 460) return "^BY" + 3;
    if (this.zpl.dotWidth > 328) return "^BY" + 2;
    return "^BY" + 1;
  }

  private barcodeWidth(): number {
    if (this.zpl.dotWidth > 650) return 580;
    if (this.zpl.dotWidth > 460) return 440;
    if (this.zpl.dotWidth > 328) return 278;
    return 140;
  }
}
