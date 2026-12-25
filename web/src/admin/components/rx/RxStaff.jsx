import { useEffect, useState } from 'react';
import { pharmacistApi } from '../../../shared/api/rxApi.js';
import DataTable from '../DataTable.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import { ErrorMessage, Spinner } from '../../../shared/components/ui/Feedback.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';

const BLANK = { name: '', email: '', phone: '', licenseNo: '', password: '' };

// The owner's list of pharmacist logins: add, change the licence number, reset a password, remove.
export default function RxStaff() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(null); // { id?, ...fields }
  const [pw, setPw] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const load = () =>
    pharmacistApi
      .staff()
      .then((result) => setList(result.pharmacists))
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    setBusy(true);
    setProblem('');
    try {
      if (edit.id)
        await pharmacistApi.saveStaff(edit.id, { name: edit.name, licenseNo: edit.licenseNo });
      else
        await pharmacistApi.addStaff({
          name: edit.name,
          email: edit.email,
          phone: edit.phone || undefined,
          licenseNo: edit.licenseNo,
          password: edit.password,
        });
      toast(edit.id ? 'Pharmacist saved' : 'Pharmacist added');
      setEdit(null);
      load();
    } catch (failure) {
      setProblem(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const resetPw = async () => {
    setBusy(true);
    setProblem('');
    try {
      await pharmacistApi.resetStaffPassword(pw.id, pw.password);
      toast('Password changed');
      setPw(null);
    } catch (failure) {
      setProblem(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (place) => {
    if (
      !(await confirm({
        title: `Remove ${place.name}?`,
        text: 'They can no longer sign in. Prescriptions they approved stay on record.',
        confirmLabel: 'Remove',
      }))
    )
      return;
    try {
      await pharmacistApi.removeStaff(place.id);
      toast('Pharmacist removed');
      load();
    } catch (failure) {
      setError(failure.message);
    }
  };

  if (!list) return error ? <ErrorMessage message={error} /> : <Spinner />;
  return (
    <div className="rx-desk">
      <Callout
        tone="info"
        title="Pharmacists sign in at /login and see only the prescription desk."
      >
        They can review prescriptions and print the register. They cannot see orders, products or
        settings.
      </Callout>
      <ErrorMessage message={error} />
      <div>
        <Button
          onClick={() => {
            setProblem('');
            setEdit({ ...BLANK });
          }}
          data-testid="add-pharmacist"
        >
          Add pharmacist
        </Button>
      </div>
      <DataTable
        rows={list}
        empty={{
          title: 'No pharmacists yet',
          text: 'Add the people who check prescriptions. You can also review them yourself.',
        }}
        columns={[
          { key: 'name', label: 'Name', primary: true },
          { key: 'email', label: 'Email' },
          { key: 'license_no', label: 'Licence no.', render: (item) => item.license_no || '—' },
          {
            key: 'actions',
            label: '',
            align: 'right',
            render: (product) => (
              <span className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(event) => {
                    event.stopPropagation();
                    setProblem('');
                    setEdit({
                      id: product.id,
                      name: product.name,
                      email: product.email,
                      licenseNo: product.license_no || '',
                    });
                  }}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(event) => {
                    event.stopPropagation();
                    setProblem('');
                    setPw({ id: product.id, name: product.name, password: '' });
                  }}
                >
                  Password
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(event) => {
                    event.stopPropagation();
                    remove(product);
                  }}
                >
                  Remove
                </Button>
              </span>
            ),
          },
        ]}
      />
      <Sheet
        open={!!edit}
        onClose={() => setEdit(null)}
        variant="drawer"
        title={edit?.id ? 'Edit pharmacist' : 'Add pharmacist'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={save} data-testid="save-pharmacist">
              {edit?.id ? 'Save' : 'Add pharmacist'}
            </Button>
          </>
        }
      >
        {edit && (
          <div className="stack" style={{ gap: 12 }}>
            <ErrorMessage message={problem} />
            <Field
              label="Name"
              value={edit.name}
              maxLength={80}
              onChange={(event) => setEdit({ ...edit, name: event.target.value })}
              data-testid="ph-name"
            />
            <Field
              label="Email"
              type="email"
              value={edit.email}
              disabled={!!edit.id}
              onChange={(event) => setEdit({ ...edit, email: event.target.value })}
              data-testid="ph-email"
            />
            {!edit.id && (
              <Field
                label="Phone"
                optional
                phone
                value={edit.phone}
                onChange={(event) => setEdit({ ...edit, phone: event.target.value })}
              />
            )}
            <Field
              label="Licence number"
              optional
              value={edit.licenseNo}
              maxLength={40}
              onChange={(event) => setEdit({ ...edit, licenseNo: event.target.value })}
              icon={false}
            />
            {!edit.id && (
              <Field
                label="Password"
                type="password"
                hint="At least 8 characters."
                value={edit.password}
                onChange={(event) => setEdit({ ...edit, password: event.target.value })}
                data-testid="ph-password"
                autoComplete="new-password"
              />
            )}
          </div>
        )}
      </Sheet>
      <Sheet
        open={!!pw}
        onClose={() => setPw(null)}
        variant="drawer"
        title={pw ? `New password for ${pw.name}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPw(null)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={resetPw}>
              Change password
            </Button>
          </>
        }
      >
        {pw && (
          <div className="stack" style={{ gap: 12 }}>
            <ErrorMessage message={problem} />
            <Field
              label="New password"
              type="password"
              hint="At least 8 characters."
              value={pw.password}
              onChange={(event) => setPw({ ...pw, password: event.target.value })}
              autoComplete="new-password"
            />
          </div>
        )}
      </Sheet>
    </div>
  );
}
