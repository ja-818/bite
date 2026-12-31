// The page that opens when the extension is in: what to say, and where the icon is.
for (const button of document.querySelectorAll("button")) {
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(button.previousElementSibling.textContent);
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy"; }, 1500);
  });
}
const showPin = async () => { document.querySelector("#pin").hidden = (await chrome.action.getUserSettings()).isOnToolbar; };
showPin();
setInterval(showPin, 1000);
