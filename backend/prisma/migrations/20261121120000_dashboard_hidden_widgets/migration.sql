-- Student dashboard personalization: widgets a user chose to hide. Additive; existing rows hide nothing.
ALTER TABLE "dashboard_layouts" ADD COLUMN "hiddenWidgets" TEXT[] DEFAULT ARRAY[]::TEXT[];
