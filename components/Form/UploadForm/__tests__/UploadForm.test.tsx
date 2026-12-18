import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { Mock } from "vitest"

import { API_CONNECTION_FAILED, EXCEL_VALIDATION_ERROR } from "@/utils/error"

import UploadForm from "../UploadForm"

// Mock fetch globally
global.fetch = vi.fn()

// Loosely-typed accessor so per-test mock responses can be partial objects
const mockFetch = () => global.fetch as unknown as Mock

// Test constants
const DOWNLOAD_BUTTON_TEXT = /lataa excel/i

// Test helpers
const createMockExcelFile = (name = "test.xlsx", content = "") =>
  new File([content], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })

const mockSuccessfulPreviewResponseRow = {
  Nimi: "Test Event",
  Ryhmä: "Test Group",
  Tapahtumatyyppi: "Ottelu",
  Tapahtumapaikka: "Namika Areena LIIKE ON LÄÄKE B",
  Alkaa: "2024-01-01 10:00:00",
  Päättyy: "2024-01-01 11:00:00",
  Ilmoittautuminen: "Valituille henkilöille",
  Näkyvyys: "Näkyy ryhmälle",
  Kuvaus: "Test Description",
}

const mockSuccessfulPreviewResponse = {
  ok: true,
  json: () => Promise.resolve({ data: [mockSuccessfulPreviewResponseRow] }),
}

const dropFiles = (files: File[]) => {
  const dropzone = screen.getByTestId("dropzone")
  // happy-dom builds a real DragEvent whose dataTransfer would override an init
  // object, so create the event and pin our own dataTransfer onto it instead.
  const event = createEvent.drop(dropzone)
  // react-dropzone reads dropped files from `items`, as browsers expose them.
  const items = files.map((file) => ({
    kind: "file",
    type: file.type,
    getAsFile: () => file,
  }))
  Object.defineProperty(event, "dataTransfer", {
    value: { files, items, types: ["Files"] },
  })
  fireEvent(dropzone, event)
}

const dropFilesAndWaitForPreview = async (files: File[]) => {
  dropFiles(files)
  await waitFor(() => {
    expect(screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })).toBeInTheDocument()
  })
}

const mockDownloadEnvironment = () => {
  const mockClick = vi.fn()
  const originalCreateElement = document.createElement.bind(document)
  const originalAppendChild = document.body.appendChild.bind(document.body)

  // Only the download link is faked; React still needs real elements to render
  document.createElement = vi.fn((tagName: string) =>
    tagName === "a"
      ? { href: "", download: "", click: mockClick, remove: vi.fn() }
      : originalCreateElement(tagName)
  ) as typeof document.createElement
  document.body.appendChild = vi.fn() as typeof document.body.appendChild

  return {
    mockClick,
    restore: () => {
      document.createElement = originalCreateElement
      document.body.appendChild = originalAppendChild
    },
  }
}

describe("UploadForm", () => {
  // Mock URL methods
  const mockCreateObjectURL = vi.fn()
  const mockRevokeObjectURL = vi.fn()

  beforeEach(() => {
    // Reset all mocks before each test
    vi.resetAllMocks()

    // Stub only the object-URL helpers so the global URL constructor stays intact
    URL.createObjectURL = mockCreateObjectURL
    URL.revokeObjectURL = mockRevokeObjectURL

    mockCreateObjectURL.mockReturnValue("blob:test-url")
    // Set default successful response
    mockFetch().mockResolvedValue(mockSuccessfulPreviewResponse)
  })

  afterEach(() => {
    // Clean up any DOM modifications
    vi.restoreAllMocks()
  })

  it("renders all form elements", () => {
    render(<UploadForm />)
    // Check for form field labels using getAllByText since MUI renders labels in multiple places
    expect(screen.getAllByText(/1\. Joukkue/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/2\. Vuosi/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/3\. Kokoontumisaika/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/4\. Tapahtuman kesto/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/5\. Tapahtumatyyppi/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/6\. Ilmoittautuminen/i).length).toBeGreaterThan(0)
  })

  it("renders dropzone with instructions", () => {
    render(<UploadForm />)
    expect(
      screen.getByText("Pudota eLSA:sta haetut excel-tiedostot tai klikkaa valitaksesi")
    ).toBeInTheDocument()
  })

  it("shows a loading message until the preview arrives", async () => {
    let resolvePreview: (response: unknown) => void = () => undefined
    mockFetch().mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePreview = resolve
      })
    )
    render(<UploadForm />)

    dropFiles([createMockExcelFile()])
    expect(await screen.findByText("Luetaan tiedostoa…")).toBeInTheDocument()

    resolvePreview(mockSuccessfulPreviewResponse)
    await waitFor(() => {
      expect(screen.queryByText("Luetaan tiedostoa…")).not.toBeInTheDocument()
    })
    expect(screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })).toBeInTheDocument()
  })

  it("ignores a preview response that arrives after a newer request", async () => {
    const previewResponse = (name: string) => ({
      ok: true,
      json: () =>
        Promise.resolve({
          data: [{ ...mockSuccessfulPreviewResponseRow, Nimi: name }],
        }),
    })
    let resolveFirst: (response: unknown) => void = () => undefined
    mockFetch()
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve
        })
      )
      .mockResolvedValueOnce(previewResponse("Newer preview"))
    render(<UploadForm />)

    dropFiles([createMockExcelFile("first.xlsx")])
    await screen.findByText("first.xlsx")
    dropFiles([createMockExcelFile("second.xlsx")])
    expect(await screen.findByText("Newer preview")).toBeInTheDocument()

    resolveFirst(previewResponse("Outdated preview"))
    await waitFor(() => {
      expect(mockFetch()).toHaveBeenCalledTimes(2)
    })
    expect(screen.queryByText("Outdated preview")).not.toBeInTheDocument()
    expect(screen.getByText("Newer preview")).toBeInTheDocument()
  })

  it("shows download button after successful file upload", async () => {
    render(<UploadForm />)

    // Initially no download button
    expect(screen.queryByRole("button", { name: DOWNLOAD_BUTTON_TEXT })).not.toBeInTheDocument()

    // Upload file and wait for preview
    await dropFilesAndWaitForPreview([createMockExcelFile()])

    // Download button should now be visible
    expect(screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })).toBeInTheDocument()
  })

  it("handles preview API error correctly", async () => {
    // Mock the preview API to return an error
    mockFetch().mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ message: "Test error message" }),
    })

    render(<UploadForm />)

    // Upload a file to trigger the preview API call
    dropFiles([createMockExcelFile()])

    // Wait for error message to appear
    await waitFor(() => {
      expect(screen.getByText("Test error message")).toBeInTheDocument()
    })
  })

  it("marks the file that failed to convert in red", async () => {
    mockFetch().mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ message: "Test error message", fileName: "broken.xlsx" }),
    })
    render(<UploadForm />)

    dropFiles([createMockExcelFile("good.xlsx"), createMockExcelFile("broken.xlsx")])
    await screen.findByText("Test error message")

    expect(screen.getByText("broken.xlsx").closest(".MuiChip-root")).toHaveClass(
      "MuiChip-colorError"
    )
    expect(screen.getByText("good.xlsx").closest(".MuiChip-root")).toHaveClass(
      "MuiChip-colorSuccess"
    )
  })

  it("triggers preview API call when form fields change after file upload", async () => {
    render(<UploadForm />)

    // First upload a file to enable preview functionality
    await dropFilesAndWaitForPreview([createMockExcelFile()])

    // Find comboboxes by their roles
    const comboboxes = screen.getAllByRole("combobox")
    expect(comboboxes.length).toBeGreaterThan(0)

    // The first call was the initial preview, clear that
    mockFetch().mockClear()
    mockFetch().mockResolvedValue(mockSuccessfulPreviewResponse)

    // Open a dropdown and change value
    fireEvent.mouseDown(comboboxes[1]) // Year dropdown

    // Find and click the year that is not selected by default (next year, or this year in December)
    const listbox = within(screen.getByRole("listbox"))
    const today = new Date()
    const otherYear = today.getFullYear() + (today.getMonth() === 11 ? 0 : 1)
    fireEvent.click(listbox.getByText(String(otherYear)))

    // Verify that the preview API was called
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalled()
    })
  })

  describe("default year", () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    const previewedYear = async (today: Date) => {
      vi.useFakeTimers({ toFake: ["Date"] })
      vi.setSystemTime(today)
      mockFetch().mockClear()

      render(<UploadForm />)
      await dropFilesAndWaitForPreview([createMockExcelFile()])

      const [, init] = mockFetch().mock.calls[0] as [string, { body: FormData }]
      return init.body.get("year")
    }

    it("is the current year for most of the year", async () => {
      expect(await previewedYear(new Date(2026, 10, 30))).toBe("2026")
    })

    it("is the next year in December, when the upcoming games are next spring's", async () => {
      expect(await previewedYear(new Date(2026, 11, 1))).toBe("2027")
    })
  })

  it("displays error message when Excel file has incorrect format", async () => {
    // Mock the fetch response for an error case
    mockFetch().mockResolvedValueOnce({
      ok: false,
      json: () =>
        Promise.resolve({
          message: EXCEL_VALIDATION_ERROR,
        }),
    })

    render(<UploadForm />)

    // Upload the file via dropzone
    dropFiles([createMockExcelFile("test.xlsx", "dummy content")])

    // Wait for the error message to appear
    await waitFor(() => {
      expect(screen.getByText(EXCEL_VALIDATION_ERROR)).toBeInTheDocument()
    })
  })

  it("clears error message when new file is selected", async () => {
    // First mock an error response, then a successful response
    mockFetch()
      .mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ message: "Excel-tiedoston prosessointi epäonnistui." }),
      })
      .mockResolvedValueOnce(mockSuccessfulPreviewResponse)

    render(<UploadForm />)

    // Upload first file (error case)
    dropFiles([createMockExcelFile("test1.xlsx", "dummy content")])

    // Wait for error message
    await waitFor(() => {
      expect(screen.getByText(/Virhe/i)).toBeInTheDocument()
    })

    // Upload second file (success case) - this replaces all files
    dropFiles([createMockExcelFile("test2.xlsx", "dummy content")])

    // Wait for success message
    await waitFor(() => {
      expect(screen.getByText(/tiedosto.*luettu onnistuneesti!/i)).toBeInTheDocument()
    })

    // Verify error message is gone
    expect(screen.queryByText(/Virhe/i)).not.toBeInTheDocument()
  })

  it("hides settings fields and does not call preview without a file", () => {
    render(<UploadForm />)

    // Settings fields stay hidden until a file is read successfully
    expect(screen.queryAllByRole("combobox")).toHaveLength(0)

    // Should not call fetch since no file is selected
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it("handles download functionality", async () => {
    render(<UploadForm />)

    // Upload file and wait for preview
    await dropFilesAndWaitForPreview([createMockExcelFile()])

    // Mock successful download response
    mockFetch().mockResolvedValueOnce({
      ok: true,
      blob: () =>
        Promise.resolve(
          new Blob(["test"], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          })
        ),
    })

    // Mock DOM methods for download
    const downloadMock = mockDownloadEnvironment()

    // Trigger download
    const downloadButton = screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })
    fireEvent.click(downloadButton)

    // Verify download was triggered
    await waitFor(() => {
      expect(downloadMock.mockClick).toHaveBeenCalled()
    })

    // Restore DOM methods
    downloadMock.restore()
  })

  it("thanks the team manager after a successful download", async () => {
    render(<UploadForm />)
    await dropFilesAndWaitForPreview([createMockExcelFile()])
    expect(screen.queryByText(/kiitos, että teet tätä/i)).not.toBeInTheDocument()

    mockFetch().mockResolvedValueOnce({ ok: true, blob: () => Promise.resolve(new Blob(["x"])) })
    const downloadMock = mockDownloadEnvironment()
    fireEvent.click(screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT }))

    expect(await screen.findByText(/kiitos, että teet tätä/i)).toBeInTheDocument()
    expect(screen.getByText(/^1 tapahtuma valmiina/)).toBeInTheDocument()
    downloadMock.restore()

    // A new set of files starts over
    dropFiles([createMockExcelFile("another.xlsx")])
    await waitFor(() => {
      expect(screen.queryByText(/kiitos, että teet tätä/i)).not.toBeInTheDocument()
    })
  })

  it("handles download API error", async () => {
    render(<UploadForm />)

    // Upload file and wait for preview
    await dropFilesAndWaitForPreview([createMockExcelFile()])

    // Mock download API error
    mockFetch().mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ message: "Download failed" }),
    })

    // Trigger download
    const downloadButton = screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })
    fireEvent.click(downloadButton)

    // Wait for error message
    await waitFor(() => {
      expect(screen.getByText("Download failed")).toBeInTheDocument()
    })
  })

  it("handles network error during preview", async () => {
    render(<UploadForm />)

    // Mock network error
    mockFetch().mockRejectedValueOnce(new Error("Network error"))

    // Upload file
    dropFiles([createMockExcelFile()])

    // Wait for error message
    await waitFor(() => {
      expect(screen.getByText(API_CONNECTION_FAILED)).toBeInTheDocument()
    })
    // The browser's own technical message is not shown to the user
    expect(screen.queryByText(/Network error/)).not.toBeInTheDocument()
  })

  it("shows a friendly message when the server answers with something other than JSON", async () => {
    mockFetch().mockResolvedValueOnce({
      ok: false,
      json: () => Promise.reject(new SyntaxError("Unexpected token '<'")),
    })
    render(<UploadForm />)

    dropFiles([createMockExcelFile()])

    await waitFor(() => {
      expect(screen.getByText(API_CONNECTION_FAILED)).toBeInTheDocument()
    })
  })

  it("handles network error during download", async () => {
    render(<UploadForm />)

    // Upload file and wait for preview
    await dropFilesAndWaitForPreview([createMockExcelFile()])

    // Mock network error for download
    mockFetch().mockRejectedValueOnce(new Error("Download network error"))

    // Trigger download
    const downloadButton = screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })
    fireEvent.click(downloadButton)

    // Wait for error message
    await waitFor(() => {
      expect(screen.getByText(API_CONNECTION_FAILED)).toBeInTheDocument()
    })
  })

  it("shows loading state during download", async () => {
    render(<UploadForm />)

    // Upload file and wait for preview
    await dropFilesAndWaitForPreview([createMockExcelFile()])

    // Mock delayed download response
    let resolveDownload: (_response: Response) => void
    const delayedDownload = new Promise<Response>((resolve) => {
      resolveDownload = resolve
    })
    mockFetch().mockReturnValueOnce(delayedDownload)

    // Trigger download
    const downloadButton = screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })
    fireEvent.click(downloadButton)

    // Check loading state
    await waitFor(() => {
      expect(downloadButton).toBeDisabled()
    })

    // Resolve the download
    resolveDownload!({
      ok: true,
      blob: () => Promise.resolve(new Blob(["test"])),
    } as Response)

    // Wait for loading to finish
    await waitFor(() => {
      expect(downloadButton).not.toBeDisabled()
    })
  })

  describe("Multiple files support", () => {
    it("shows file count in success message for multiple files", async () => {
      render(<UploadForm />)

      // Upload multiple files
      const files = [createMockExcelFile("file1.xlsx"), createMockExcelFile("file2.xlsx")]
      await dropFilesAndWaitForPreview(files)

      // Check success message shows correct count
      expect(screen.getByText(/2 tiedostoa luettu onnistuneesti!/)).toBeInTheDocument()
    })

    it("shows file count in success message for single file", async () => {
      render(<UploadForm />)

      // Upload single file
      await dropFilesAndWaitForPreview([createMockExcelFile()])

      // Check success message for single file
      expect(screen.getByText(/1 tiedosto luettu onnistuneesti!/)).toBeInTheDocument()
    })

    it("displays all uploaded files in the list", async () => {
      render(<UploadForm />)

      const files = [createMockExcelFile("file1.xlsx"), createMockExcelFile("file2.xlsx")]
      await dropFilesAndWaitForPreview(files)

      // Both files should be visible
      expect(screen.getByText("file1.xlsx")).toBeInTheDocument()
      expect(screen.getByText("file2.xlsx")).toBeInTheDocument()
    })
  })

  describe("Demo mode", () => {
    const DEMO_INFO_TEXT = /Demotila aktivoitu/i

    const mockDemoFileResponse = {
      ok: true,
      blob: () =>
        Promise.resolve(
          new Blob(["demo content"], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          })
        ),
    }

    // Toggling the switch on opens a confirmation dialog; activate from there.
    const enableDemoMode = async () => {
      fireEvent.click(screen.getByRole("switch"))
      const confirmButton = await screen.findByRole("button", { name: /Aktivoi demotila/i })
      fireEvent.click(confirmButton)
      // Wait for the dialog to close so the rest of the UI is interactive again
      await waitFor(() => {
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      })
    }

    it("renders demo switch with label", () => {
      render(<UploadForm />)

      expect(screen.getByText("Demotila")).toBeInTheDocument()
      expect(screen.getByRole("switch", { name: "Demotila" })).toBeInTheDocument()
    })

    it("opens an explanatory dialog before enabling demo mode", async () => {
      render(<UploadForm />)

      fireEvent.click(screen.getByRole("switch"))

      // Dialog explains what demo mode is and offers to enable it
      expect(await screen.findByRole("alertdialog")).toBeInTheDocument()
      expect(screen.getByText(/Aktivoi demotila\?/i)).toBeInTheDocument()
      expect(screen.getByRole("button", { name: /Aktivoi demotila/i })).toBeInTheDocument()

      // Demo file is not fetched until the user confirms
      expect(global.fetch).not.toHaveBeenCalled()
    })

    it("loads demo file when switch is enabled", async () => {
      // First call: fetch demo file, second call: preview API
      mockFetch()
        .mockResolvedValueOnce(mockDemoFileResponse)
        .mockResolvedValueOnce(mockSuccessfulPreviewResponse)

      render(<UploadForm />)

      // Enable demo mode (via confirmation dialog)
      await enableDemoMode()

      // Wait for demo info alert to appear
      await waitFor(() => {
        expect(screen.getByText(DEMO_INFO_TEXT)).toBeInTheDocument()
      })

      // Verify demo file was fetched
      expect(global.fetch).toHaveBeenCalledWith("/elsa-demo.xlsx")
    })

    it("shows preview after demo file is loaded", async () => {
      mockFetch()
        .mockResolvedValueOnce(mockDemoFileResponse)
        .mockResolvedValueOnce(mockSuccessfulPreviewResponse)

      render(<UploadForm />)

      // Enable demo mode (via confirmation dialog)
      await enableDemoMode()

      // Wait for download button (indicates preview loaded)
      await waitFor(() => {
        expect(screen.getByRole("button", { name: DOWNLOAD_BUTTON_TEXT })).toBeInTheDocument()
      })
    })

    it("shows demo-specific success message when demo file is loaded", async () => {
      mockFetch()
        .mockResolvedValueOnce(mockDemoFileResponse)
        .mockResolvedValueOnce(mockSuccessfulPreviewResponse)

      render(<UploadForm />)

      // Enable demo mode (via confirmation dialog)
      await enableDemoMode()

      // Wait for demo-specific success message
      await waitFor(() => {
        expect(screen.getByText(/Demo-Excelin lataus onnistui!/)).toBeInTheDocument()
      })
    })

    it("clears demo state when switch is disabled", async () => {
      mockFetch()
        .mockResolvedValueOnce(mockDemoFileResponse)
        .mockResolvedValueOnce(mockSuccessfulPreviewResponse)

      render(<UploadForm />)

      // Enable demo mode (via confirmation dialog)
      await enableDemoMode()

      // Wait for demo to load
      await waitFor(() => {
        expect(screen.getByText(DEMO_INFO_TEXT)).toBeInTheDocument()
      })

      // Disable demo mode (switch is on now, toggling off needs no dialog)
      fireEvent.click(screen.getByRole("switch"))

      // Demo info should be hidden
      await waitFor(() => {
        expect(screen.queryByText(DEMO_INFO_TEXT)).not.toBeInTheDocument()
      })

      // Preview should be cleared
      expect(screen.queryByRole("button", { name: DOWNLOAD_BUTTON_TEXT })).not.toBeInTheDocument()
    })

    it("shows error when demo file fetch fails", async () => {
      mockFetch().mockResolvedValueOnce({
        ok: false,
      })

      render(<UploadForm />)

      // Enable demo mode (via confirmation dialog)
      await enableDemoMode()

      // Wait for error message
      await waitFor(() => {
        expect(screen.getByText(/Demo-tiedoston lataus epäonnistui/)).toBeInTheDocument()
      })
    })

    it("disables dropzone when in demo mode", async () => {
      mockFetch()
        .mockResolvedValueOnce(mockDemoFileResponse)
        .mockResolvedValueOnce(mockSuccessfulPreviewResponse)

      render(<UploadForm />)

      // Enable demo mode (via confirmation dialog)
      await enableDemoMode()

      // Wait for demo to load
      await waitFor(() => {
        expect(screen.getByText(DEMO_INFO_TEXT)).toBeInTheDocument()
      })

      // Dropzone should be disabled (has disabled styling)
      const dropzone = screen.getByTestId("dropzone")
      expect(dropzone).toHaveStyle({ opacity: "0.5" })
    })
  })
})
