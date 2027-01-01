# Run from the repository root with Rscript r/tests/stockholm.R.
source("r/msacanvas/R/msacanvas.R")

check_fixture <- function(name, compressed, error = NULL) {
  path <- file.path("tests/fixtures/stockholm", paste0(name, ".sto"))
  if (compressed) {
    gz <- tempfile(fileext = ".sto.gz")
    on.exit(unlink(gz))
    con <- gzfile(gz, "wt")
    tryCatch(writeLines(readLines(path), con), finally = close(con))
    path <- gz
  }
  if (!is.null(error)) {
    message <- tryCatch({ msa_wire(path); "" }, error = conditionMessage)
    stopifnot(grepl(error, message, fixed = TRUE))
    return(invisible(NULL))
  }
  alignment <- msa_wire(path)$alignment
  stopifnot(identical(alignment$name, "Family"), identical(alignment$rows, list(
    list(name = "x/5-8", sequence = "ACGT", metadata = list(start = 5L)),
    list(name = "y", sequence = "A-GT")
  )))
}

for (compressed in c(FALSE, TRUE)) {
  check_fixture("interleaved", compressed)
  check_fixture("missing", compressed, "missing its // terminator")
  check_fixture("multiple", compressed, "Multiple Stockholm alignments")
}
